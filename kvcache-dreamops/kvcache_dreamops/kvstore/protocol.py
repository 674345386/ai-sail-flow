"""对齐 vLLM KVConnector / LMCache / Mooncake 语义的统一接口协议与数据结构.

参考开源生态核心原语：
- vLLM KVConnectorBase: get_num_new_matched_tokens / start_load_kv / save_kv_layer
- LMCache / Mooncake Transfer Engine: lookup_prefix / batch_get / batch_put / evict / health
"""

from __future__ import annotations

import hashlib
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class CacheTier(str, Enum):
    HBM = "L1_HBM"
    DRAM = "L2_DRAM"
    NVME = "L3_NVME"
    REMOTE = "L4_REMOTE"
    MISS = "MISS"


@dataclass
class PrefixBlockKey:
    """基于前序链式哈希的 KV Block 唯一键（对齐 vLLM Automatic Prefix Caching）."""

    block_hash: str
    block_index: int
    token_count: int
    prefix_group: str = "default"


def compute_prefix_block_keys(
    tokens: list[str],
    block_size: int = 16,
    prefix_group: str = "default",
) -> list[PrefixBlockKey]:
    """按块计算链式前缀哈希：第 i 块的 hash 依赖第 i-1 块的 hash 与当前块 tokens."""
    keys: list[PrefixBlockKey] = []
    prev_hash = "root"
    for idx in range(0, len(tokens), block_size):
        chunk = tokens[idx : idx + block_size]
        if not chunk:
            continue
        h = hashlib.sha256(f"{prev_hash}|{' '.join(chunk)}".encode("utf-8")).hexdigest()[:16]
        keys.append(
            PrefixBlockKey(
                block_hash=h,
                block_index=idx // block_size,
                token_count=len(chunk),
                prefix_group=prefix_group,
            )
        )
        prev_hash = h
    return keys


@dataclass
class BlockLookupResult:
    block_hash: str
    tier: CacheTier
    node_id: str | None = None
    hit: bool = False


@dataclass
class BlockLoadResult:
    block_hash: str
    tier: CacheTier
    success: bool
    bytes_read: int = 0
    read_latency_ms: float = 0.0
    lock_wait_ms: float = 0.0
    queue_wait_ms: float = 0.0
    transport_ms: float = 0.0
    node_id: str | None = None
    fallback_recompute: bool = False
    error: str | None = None


@dataclass
class BlockStoreResult:
    block_hash: str
    tiers_written: list[str] = field(default_factory=list)
    bytes_written: int = 0
    write_latency_ms: float = 0.0
    evicted_blocks: int = 0
    error: str | None = None


@dataclass
class KVRequestTraceSummary:
    """单次推理请求贯通 Prefill/Decode 与 KV 存储的联合指标摘要."""

    request_id: str
    trace_id: str
    prompt_tokens: int
    output_tokens: int
    total_blocks: int
    hit_blocks: int
    hit_ratio: float
    tier_hits: dict[str, int]
    kv_lookup_ms: float
    kv_load_ms: float
    kv_store_ms: float
    lock_wait_ms: float
    queue_wait_ms: float
    transport_ms: float
    prefill_compute_ms: float
    decode_compute_ms: float
    ttft_ms: float
    tpot_ms: float
    total_latency_ms: float
    # 缓存净收益 = (无缓存理论 Prefill 耗时) - (实际 Prefill 耗时 + KV 查找/读取耗时)
    # 若 < 0，说明命中了但读取太慢，出现“缓存负收益（Negative Cache Gain）”！
    baseline_prefill_ms: float
    cache_net_gain_ms: float
    fallback_blocks: int
    fallback_reason: str | None = None
    circuit_breaker_open: bool = False
    node_breakdown: dict[str, Any] = field(default_factory=dict)


class KVConnectorBase(ABC):
    """对齐 vLLM KVConnector / Mooncake / LMCache 的统一接入协议抽象."""

    @abstractmethod
    def lookup_prefix(
        self,
        keys: list[PrefixBlockKey],
        trace_id: str,
    ) -> list[BlockLookupResult]:
        """查询前缀 Block 命中的最高存储层级."""

    @abstractmethod
    def load_kv(
        self,
        keys: list[PrefixBlockKey],
        trace_id: str,
    ) -> list[BlockLoadResult]:
        """从命中的存储层（HBM/DRAM/NVMe/Remote）加载真实 KV Block 数据."""

    @abstractmethod
    def store_kv(
        self,
        keys: list[PrefixBlockKey],
        payloads: dict[str, bytes],
        trace_id: str,
    ) -> list[BlockStoreResult]:
        """写入新生成的 KV Block 并触发异步分级落盘/远端副本."""

    @abstractmethod
    def evict_blocks(self, tier: CacheTier, count: int) -> int:
        """按策略淘汰指定层级 Block."""

    @abstractmethod
    def health_check(self) -> dict[str, Any]:
        """返回各层水位、节点健康度、熔断器与故障注入状态."""
