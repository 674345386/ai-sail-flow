"""真实四级分层 KVCacheStore 引擎（L1 HBM / L2 DRAM / L3 Local NVMe / L4 Remote TCP）.

工程特性：
1. 真实 OS 级 I/O 与网络：
   - L2 DRAM: 真实 bytearray 内存池 + 互斥锁（可注入前缀热点锁争用）+ LRU 淘汰
   - L3 NVMe: 真实本地文件异步读写（ThreadPoolExecutor）+ 队列排队耗时统计 + 慢盘/写回阻塞故障
   - L4 Remote: 真实独立进程 TCP Socket 客户端 + 一致性哈希分片 + 节点隔离 + 熔断器 + 灰度恢复
2. 完整实现 KVConnectorBase（对齐 vLLM / LMCache / Mooncake 原语）。
"""

from __future__ import annotations

import hashlib
import os
import socket
import threading
import time
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from kvcache_dreamops.config import StorageConfig
from kvcache_dreamops.kvstore.protocol import (
    BlockLoadResult,
    BlockLookupResult,
    BlockStoreResult,
    CacheTier,
    KVConnectorBase,
    PrefixBlockKey,
)
from kvcache_dreamops.kvstore.remote_node import recv_frame, send_frame


@dataclass
class RemoteNodeEndpoint:
    node_id: str
    host: str
    port: int
    isolated: bool = False          # 运维控制：节点故障隔离标记
    canary_weight: float = 1.0      # 灰度恢复权重 (0.0 ~ 1.0)
    consecutive_failures: int = 0
    last_error: str | None = None
    last_rtt_ms: float = 0.0


class RemoteTCPClient:
    """面向单个独立进程 TCP 节点的轻量同步客户端（带真实超时控制）."""

    def __init__(self, endpoint: RemoteNodeEndpoint, timeout_ms: float) -> None:
        self.endpoint = endpoint
        self.timeout_s = max(0.05, timeout_ms / 1000.0)

    def request(
        self,
        header: dict[str, Any],
        payload: bytes = b"",
        timeout_override_s: float | None = None,
    ) -> tuple[dict[str, Any], bytes, float]:
        t0 = time.perf_counter()
        timeout = timeout_override_s if timeout_override_s is not None else self.timeout_s
        with socket.create_connection((self.endpoint.host, self.endpoint.port), timeout=timeout) as sock:
            sock.settimeout(timeout)
            send_frame(sock, header, payload)
            resp_header, resp_payload = recv_frame(sock)
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        self.endpoint.last_rtt_ms = round(rtt_ms, 3)
        return resp_header, resp_payload, rtt_ms


class TieredKVCacheStore(KVConnectorBase):
    """四级分层 KVCacheStore 核心存储引擎."""

    def __init__(self, config: StorageConfig, hbm_read_ms: float = 0.35) -> None:
        self.cfg = config
        self.hbm_read_ms = hbm_read_ms
        self.cfg.nvme_dir.mkdir(parents=True, exist_ok=True)

        # L1 HBM 逻辑页表（记录 block_hash -> refcount / byte_len）
        self._hbm_lock = threading.Lock()
        self._hbm_blocks: OrderedDict[str, int] = OrderedDict()

        # L2 DRAM 真实内存池
        self._dram_lock = threading.Lock()
        self._dram_blocks: OrderedDict[str, bytearray] = OrderedDict()

        # L3 Local NVMe 真实磁盘文件索引 + 异步线程池
        self._nvme_lock = threading.Lock()
        self._nvme_blocks: OrderedDict[str, Path] = OrderedDict()
        self._nvme_executor = ThreadPoolExecutor(
            max_workers=self.cfg.nvme_io_workers,
            thread_name_prefix="kv-nvme-io",
        )

        # L4 Remote TCP 节点列表
        self.remote_endpoints: dict[str, RemoteNodeEndpoint] = {}
        for idx, (host, port) in enumerate(self.cfg.remote_nodes):
            nid = f"remote-kv-{idx + 1}"
            self.remote_endpoints[nid] = RemoteNodeEndpoint(node_id=nid, host=host, port=port)

        # 熔断器状态（连续远端超时达到阈值时自动打开，防止回退雪崩拖垮推理）
        self.circuit_breaker_open: bool = False
        self.circuit_breaker_opened_at: float | None = None
        self.circuit_breaker_threshold: int = 3
        self.remote_timeout_ms: float = self.cfg.remote_timeout_ms

        # 本地可注入故障参数
        self.local_faults: dict[str, Any] = {
            "dram_lock_contention_ms": 0.0,     # 模拟热前缀并发锁争用
            "dram_high_watermark_thrash": False,  # 模拟 DRAM 高水位抖动淘汰
            "nvme_slow_read_ms": 0.0,           # 模拟本地 NVMe 慢盘
            "nvme_writeback_blocks_read": False,  # 模拟异步 Offload 刷盘阻塞读队列
        }

        # 实时指标计数器
        self._metrics_lock = threading.Lock()
        self.metrics: dict[str, Any] = {
            "hbm_hits": 0,
            "dram_hits": 0,
            "nvme_hits": 0,
            "remote_hits": 0,
            "misses": 0,
            "fallbacks": 0,
            "dram_evictions": 0,
            "nvme_evictions": 0,
            "bytes_read_dram": 0,
            "bytes_read_nvme": 0,
            "bytes_read_remote": 0,
            "bytes_written_nvme": 0,
            "bytes_written_remote": 0,
            "lock_wait_total_ms": 0.0,
            "queue_wait_total_ms": 0.0,
            "remote_errors": 0,
        }

    def close(self) -> None:
        self._nvme_executor.shutdown(wait=False)

    def _select_remote_node(self, block_hash: str) -> RemoteNodeEndpoint | None:
        healthy = [
            ep for ep in self.remote_endpoints.values()
            if not ep.isolated and ep.canary_weight > 0.0
        ]
        if not healthy:
            return None
        healthy.sort(key=lambda e: e.node_id)
        h_val = int(hashlib.md5(block_hash.encode("utf-8")).hexdigest(), 16)
        return healthy[h_val % len(healthy)]

    def _remote_client(self, ep: RemoteNodeEndpoint) -> RemoteTCPClient:
        return RemoteTCPClient(ep, timeout_ms=self.remote_timeout_ms)

    # ---------- KVConnectorBase 接口实现 ----------

    def lookup_prefix(
        self,
        keys: list[PrefixBlockKey],
        trace_id: str,
    ) -> list[BlockLookupResult]:
        results: list[BlockLookupResult] = []
        for k in keys:
            bh = k.block_hash
            with self._hbm_lock:
                if bh in self._hbm_blocks:
                    results.append(BlockLookupResult(block_hash=bh, tier=CacheTier.HBM, hit=True))
                    continue
            with self._dram_lock:
                if bh in self._dram_blocks:
                    results.append(BlockLookupResult(block_hash=bh, tier=CacheTier.DRAM, hit=True))
                    continue
            with self._nvme_lock:
                if bh in self._nvme_blocks and self._nvme_blocks[bh].exists():
                    results.append(BlockLookupResult(block_hash=bh, tier=CacheTier.NVME, hit=True))
                    continue

            # L4 Remote 查询（若熔断器打开则直接跳过远端，避免雪崩）
            if not self.circuit_breaker_open:
                ep = self._select_remote_node(bh)
                if ep is not None:
                    try:
                        resp, _, _ = self._remote_client(ep).request(
                            {"op": "EXISTS", "key": bh, "trace_id": trace_id},
                            timeout_override_s=max(0.05, self.remote_timeout_ms / 1000.0),
                        )
                        if resp.get("ok") and resp.get("exists"):
                            results.append(
                                BlockLookupResult(
                                    block_hash=bh,
                                    tier=CacheTier.REMOTE,
                                    node_id=ep.node_id,
                                    hit=True,
                                )
                            )
                            continue
                    except Exception:
                        pass

            results.append(BlockLookupResult(block_hash=bh, tier=CacheTier.MISS, hit=False))
        return results

    def load_kv(
        self,
        keys: list[PrefixBlockKey],
        trace_id: str,
    ) -> list[BlockLoadResult]:
        lookups = self.lookup_prefix(keys, trace_id=trace_id)
        results: list[BlockLoadResult] = []
        for lkp in lookups:
            if not lkp.hit:
                with self._metrics_lock:
                    self.metrics["misses"] += 1
                results.append(
                    BlockLoadResult(
                        block_hash=lkp.block_hash,
                        tier=CacheTier.MISS,
                        success=False,
                    )
                )
                continue

            if lkp.tier == CacheTier.HBM:
                res = self._load_from_hbm(lkp.block_hash)
            elif lkp.tier == CacheTier.DRAM:
                res = self._load_from_dram(lkp.block_hash)
            elif lkp.tier == CacheTier.NVME:
                res = self._load_from_nvme(lkp.block_hash)
            else:
                res = self._load_from_remote(lkp.block_hash, lkp.node_id, trace_id)
            results.append(res)
        return results

    def _load_from_hbm(self, block_hash: str) -> BlockLoadResult:
        t0 = time.perf_counter()
        with self._hbm_lock:
            if block_hash not in self._hbm_blocks:
                return BlockLoadResult(block_hash=block_hash, tier=CacheTier.MISS, success=False)
            self._hbm_blocks.move_to_end(block_hash)
            nbytes = self._hbm_blocks[block_hash]
        # 微秒级 HBM 读取建模
        time.sleep(self.hbm_read_ms / 1000.0)
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        with self._metrics_lock:
            self.metrics["hbm_hits"] += 1
        return BlockLoadResult(
            block_hash=block_hash,
            tier=CacheTier.HBM,
            success=True,
            bytes_read=nbytes,
            read_latency_ms=round(elapsed_ms, 3),
        )

    def _load_from_dram(self, block_hash: str) -> BlockLoadResult:
        t_lock_start = time.perf_counter()
        with self._dram_lock:
            lock_wait_ms = (time.perf_counter() - t_lock_start) * 1000.0
            t_read_start = time.perf_counter()
            # 故障注入：高并发热点前缀锁争用（真实持锁延迟）
            contention_ms = float(self.local_faults.get("dram_lock_contention_ms", 0.0))
            if contention_ms > 0:
                time.sleep(contention_ms / 1000.0)
                lock_wait_ms += contention_ms

            buf = self._dram_blocks.get(block_hash)
            if buf is None:
                return BlockLoadResult(block_hash=block_hash, tier=CacheTier.MISS, success=False)
            self._dram_blocks.move_to_end(block_hash)
            # 真实内存拷贝（模拟 H2D 准备）
            copied = bytes(buf)
            read_ms = (time.perf_counter() - t_read_start) * 1000.0

        # 提升到 L1 HBM
        self._promote_hbm(block_hash, len(copied))
        with self._metrics_lock:
            self.metrics["dram_hits"] += 1
            self.metrics["bytes_read_dram"] += len(copied)
            self.metrics["lock_wait_total_ms"] += lock_wait_ms
        return BlockLoadResult(
            block_hash=block_hash,
            tier=CacheTier.DRAM,
            success=True,
            bytes_read=len(copied),
            read_latency_ms=round(read_ms + lock_wait_ms, 3),
            lock_wait_ms=round(lock_wait_ms, 3),
        )

    def _load_from_nvme(self, block_hash: str) -> BlockLoadResult:
        with self._nvme_lock:
            fpath = self._nvme_blocks.get(block_hash)
            if fpath is None or not fpath.exists():
                return BlockLoadResult(block_hash=block_hash, tier=CacheTier.MISS, success=False)
            self._nvme_blocks.move_to_end(block_hash)

        submit_ts = time.perf_counter()

        def _do_disk_read() -> tuple[bytes, float, float]:
            exec_ts = time.perf_counter()
            q_wait_ms = (exec_ts - submit_ts) * 1000.0
            if self.local_faults.get("nvme_writeback_blocks_read"):
                # 模拟异步写回刷盘占用磁盘 I/O 队列
                time.sleep(0.045)
                q_wait_ms += 45.0
            slow_ms = float(self.local_faults.get("nvme_slow_read_ms", 0.0))
            if slow_ms > 0:
                time.sleep(slow_ms / 1000.0)
            t_io = time.perf_counter()
            with open(fpath, "rb") as f:
                data = f.read()
            io_ms = (time.perf_counter() - t_io) * 1000.0 + slow_ms
            return data, q_wait_ms, io_ms

        fut = self._nvme_executor.submit(_do_disk_read)
        data, q_wait_ms, io_ms = fut.result()
        self._put_dram(block_hash, data)
        self._promote_hbm(block_hash, len(data))

        with self._metrics_lock:
            self.metrics["nvme_hits"] += 1
            self.metrics["bytes_read_nvme"] += len(data)
            self.metrics["queue_wait_total_ms"] += q_wait_ms

        return BlockLoadResult(
            block_hash=block_hash,
            tier=CacheTier.NVME,
            success=True,
            bytes_read=len(data),
            read_latency_ms=round(q_wait_ms + io_ms, 3),
            queue_wait_ms=round(q_wait_ms, 3),
        )

    def _load_from_remote(
        self,
        block_hash: str,
        node_id: str | None,
        trace_id: str,
    ) -> BlockLoadResult:
        if self.circuit_breaker_open:
            with self._metrics_lock:
                self.metrics["fallbacks"] += 1
            return BlockLoadResult(
                block_hash=block_hash,
                tier=CacheTier.REMOTE,
                success=False,
                node_id=node_id,
                fallback_recompute=True,
                error="circuit_breaker_open: fast fallback to local prefill",
            )

        ep = self.remote_endpoints.get(node_id or "") or self._select_remote_node(block_hash)
        if ep is None:
            with self._metrics_lock:
                self.metrics["fallbacks"] += 1
            return BlockLoadResult(
                block_hash=block_hash,
                tier=CacheTier.REMOTE,
                success=False,
                fallback_recompute=True,
                error="no_healthy_remote_nodes",
            )

        t0 = time.perf_counter()
        try:
            resp, payload, rtt_ms = self._remote_client(ep).request(
                {"op": "GET", "key": block_hash, "trace_id": trace_id}
            )
            if not resp.get("ok") or not resp.get("hit"):
                raise RuntimeError(resp.get("error", "remote miss or error"))

            ep.consecutive_failures = 0
            ep.last_error = None
            self._put_dram(block_hash, payload)
            self._promote_hbm(block_hash, len(payload))
            with self._metrics_lock:
                self.metrics["remote_hits"] += 1
                self.metrics["bytes_read_remote"] += len(payload)
            return BlockLoadResult(
                block_hash=block_hash,
                tier=CacheTier.REMOTE,
                success=True,
                bytes_read=len(payload),
                read_latency_ms=round(rtt_ms, 3),
                transport_ms=round(rtt_ms, 3),
                node_id=ep.node_id,
            )
        except Exception as exc:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            ep.consecutive_failures += 1
            ep.last_error = str(exc)
            if ep.consecutive_failures >= self.circuit_breaker_threshold:
                self.circuit_breaker_open = True
                self.circuit_breaker_opened_at = time.time()
            with self._metrics_lock:
                self.metrics["remote_errors"] += 1
                self.metrics["fallbacks"] += 1
            return BlockLoadResult(
                block_hash=block_hash,
                tier=CacheTier.REMOTE,
                success=False,
                read_latency_ms=round(elapsed_ms, 3),
                transport_ms=round(elapsed_ms, 3),
                node_id=ep.node_id,
                fallback_recompute=True,
                error=str(exc),
            )

    def _promote_hbm(self, block_hash: str, nbytes: int) -> None:
        with self._hbm_lock:
            self._hbm_blocks[block_hash] = nbytes
            self._hbm_blocks.move_to_end(block_hash)
            while len(self._hbm_blocks) > self.cfg.hbm_max_blocks:
                self._hbm_blocks.popitem(last=False)

    def _put_dram(self, block_hash: str, payload: bytes) -> int:
        evicted = 0
        with self._dram_lock:
            self._dram_blocks[block_hash] = bytearray(payload)
            self._dram_blocks.move_to_end(block_hash)
            # 故障注入：高水位淘汰抖动（强制将有效水位压低到 25% 引发频繁淘汰与回源）
            effective_cap = (
                max(4, self.cfg.dram_max_blocks // 4)
                if self.local_faults.get("dram_high_watermark_thrash")
                else self.cfg.dram_max_blocks
            )
            while len(self._dram_blocks) > effective_cap:
                self._dram_blocks.popitem(last=False)
                evicted += 1
        if evicted:
            with self._metrics_lock:
                self.metrics["dram_evictions"] += evicted
        return evicted

    def _put_nvme(self, block_hash: str, payload: bytes) -> int:
        fpath = self.cfg.nvme_dir / f"{block_hash}.kvbin"

        def _write() -> None:
            tmp = fpath.with_suffix(".tmp")
            with open(tmp, "wb") as f:
                f.write(payload)
                f.flush()
            os.replace(tmp, fpath)

        self._nvme_executor.submit(_write).result()
        evicted = 0
        with self._nvme_lock:
            self._nvme_blocks[block_hash] = fpath
            self._nvme_blocks.move_to_end(block_hash)
            while len(self._nvme_blocks) > self.cfg.nvme_max_blocks:
                _, old_path = self._nvme_blocks.popitem(last=False)
                try:
                    old_path.unlink(missing_ok=True)
                except OSError:
                    pass
                evicted += 1
        with self._metrics_lock:
            self.metrics["bytes_written_nvme"] += len(payload)
            self.metrics["nvme_evictions"] += evicted
        return evicted

    def store_kv(
        self,
        keys: list[PrefixBlockKey],
        payloads: dict[str, bytes],
        trace_id: str,
    ) -> list[BlockStoreResult]:
        results: list[BlockStoreResult] = []
        for k in keys:
            bh = k.block_hash
            data = payloads.get(bh) or os.urandom(self.cfg.block_payload_bytes)
            t0 = time.perf_counter()
            tiers_written: list[str] = []
            evicted = 0
            err: str | None = None

            self._promote_hbm(bh, len(data))
            tiers_written.append(CacheTier.HBM.value)

            evicted += self._put_dram(bh, data)
            tiers_written.append(CacheTier.DRAM.value)

            evicted += self._put_nvme(bh, data)
            tiers_written.append(CacheTier.NVME.value)

            if not self.circuit_breaker_open:
                ep = self._select_remote_node(bh)
                if ep is not None:
                    try:
                        resp, _, _ = self._remote_client(ep).request(
                            {"op": "PUT", "key": bh, "trace_id": trace_id},
                            payload=data,
                        )
                        if resp.get("ok"):
                            tiers_written.append(f"{CacheTier.REMOTE.value}:{ep.node_id}")
                            with self._metrics_lock:
                                self.metrics["bytes_written_remote"] += len(data)
                    except Exception as exc:
                        err = str(exc)

            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            results.append(
                BlockStoreResult(
                    block_hash=bh,
                    tiers_written=tiers_written,
                    bytes_written=len(data),
                    write_latency_ms=round(elapsed_ms, 3),
                    evicted_blocks=evicted,
                    error=err,
                )
            )
        return results

    def evict_blocks(self, tier: CacheTier, count: int) -> int:
        removed = 0
        if tier == CacheTier.HBM:
            with self._hbm_lock:
                while removed < count and self._hbm_blocks:
                    self._hbm_blocks.popitem(last=False)
                    removed += 1
        elif tier == CacheTier.DRAM:
            with self._dram_lock:
                while removed < count and self._dram_blocks:
                    self._dram_blocks.popitem(last=False)
                    removed += 1
        elif tier == CacheTier.NVME:
            with self._nvme_lock:
                while removed < count and self._nvme_blocks:
                    _, p = self._nvme_blocks.popitem(last=False)
                    p.unlink(missing_ok=True)
                    removed += 1
        return removed

    def force_tier_demotion(self, keep_tier: CacheTier) -> dict[str, int]:
        """受控实验工具：主动清空更高层缓存，强制请求穿透到目标层级（NVMe 或 Remote）."""
        cleared = {"hbm": 0, "dram": 0, "nvme": 0}
        if keep_tier in (CacheTier.DRAM, CacheTier.NVME, CacheTier.REMOTE):
            with self._hbm_lock:
                cleared["hbm"] = len(self._hbm_blocks)
                self._hbm_blocks.clear()
        if keep_tier in (CacheTier.NVME, CacheTier.REMOTE):
            with self._dram_lock:
                cleared["dram"] = len(self._dram_blocks)
                self._dram_blocks.clear()
        if keep_tier == CacheTier.REMOTE:
            with self._nvme_lock:
                cleared["nvme"] = len(self._nvme_blocks)
                for p in self._nvme_blocks.values():
                    p.unlink(missing_ok=True)
                self._nvme_blocks.clear()
        return cleared

    # ---------- 运维控制原语（故障隔离 / 灰度恢复 / 熔断重置） ----------

    def isolate_remote_node(self, node_id: str, isolate: bool = True) -> dict[str, Any]:
        ep = self.remote_endpoints.get(node_id)
        if not ep:
            raise ValueError(f"unknown remote node: {node_id}")
        ep.isolated = isolate
        if not isolate:
            ep.consecutive_failures = 0
            ep.last_error = None
        return {"node_id": node_id, "isolated": ep.isolated, "canary_weight": ep.canary_weight}

    def set_canary_weight(self, node_id: str, weight: float) -> dict[str, Any]:
        ep = self.remote_endpoints.get(node_id)
        if not ep:
            raise ValueError(f"unknown remote node: {node_id}")
        ep.canary_weight = max(0.0, min(1.0, weight))
        if ep.canary_weight > 0:
            ep.isolated = False
        return {"node_id": node_id, "isolated": ep.isolated, "canary_weight": ep.canary_weight}

    def reset_circuit_breaker(self) -> dict[str, Any]:
        self.circuit_breaker_open = False
        self.circuit_breaker_opened_at = None
        for ep in self.remote_endpoints.values():
            ep.consecutive_failures = 0
        return {"circuit_breaker_open": False}

    def set_remote_fault(self, node_id: str, faults: dict[str, Any]) -> dict[str, Any]:
        ep = self.remote_endpoints.get(node_id)
        if not ep:
            raise ValueError(f"unknown remote node: {node_id}")
        resp, _, _ = self._remote_client(ep).request({"op": "SET_FAULT", "faults": faults}, timeout_override_s=2.0)
        return resp

    def clear_all_faults(self) -> dict[str, Any]:
        self.local_faults = {
            "dram_lock_contention_ms": 0.0,
            "dram_high_watermark_thrash": False,
            "nvme_slow_read_ms": 0.0,
            "nvme_writeback_blocks_read": False,
        }
        self.reset_circuit_breaker()
        remote_res: dict[str, Any] = {}
        for nid, ep in self.remote_endpoints.items():
            ep.isolated = False
            ep.canary_weight = 1.0
            ep.consecutive_failures = 0
            ep.last_error = None
            try:
                resp, _, _ = self._remote_client(ep).request({"op": "CLEAR_FAULTS"}, timeout_override_s=2.0)
                remote_res[nid] = resp
            except Exception as exc:
                remote_res[nid] = {"ok": False, "error": str(exc)}
        return {"local_faults": dict(self.local_faults), "remote": remote_res}

    def health_check(self) -> dict[str, Any]:
        remote_states: dict[str, Any] = {}
        for nid, ep in self.remote_endpoints.items():
            state: dict[str, Any] = {
                "host": ep.host,
                "port": ep.port,
                "isolated": ep.isolated,
                "canary_weight": ep.canary_weight,
                "consecutive_failures": ep.consecutive_failures,
                "last_rtt_ms": ep.last_rtt_ms,
                "last_error": ep.last_error,
            }
            try:
                resp, _, _ = self._remote_client(ep).request({"op": "STATS"}, timeout_override_s=1.0)
                state["reachable"] = True
                state["remote_stats"] = resp
            except Exception as exc:
                state["reachable"] = False
                state["probe_error"] = str(exc)
            remote_states[nid] = state

        with self._hbm_lock:
            hbm_used = len(self._hbm_blocks)
        with self._dram_lock:
            dram_used = len(self._dram_blocks)
        with self._nvme_lock:
            nvme_used = len(self._nvme_blocks)
        with self._metrics_lock:
            metrics_snap = dict(self.metrics)

        return {
            "tiers": {
                "L1_HBM": {"used_blocks": hbm_used, "max_blocks": self.cfg.hbm_max_blocks},
                "L2_DRAM": {"used_blocks": dram_used, "max_blocks": self.cfg.dram_max_blocks},
                "L3_NVME": {
                    "used_blocks": nvme_used,
                    "max_blocks": self.cfg.nvme_max_blocks,
                    "dir": str(self.cfg.nvme_dir),
                },
                "L4_REMOTE": remote_states,
            },
            "circuit_breaker": {
                "open": self.circuit_breaker_open,
                "opened_at": self.circuit_breaker_opened_at,
                "threshold": self.circuit_breaker_threshold,
                "remote_timeout_ms": self.remote_timeout_ms,
            },
            "local_faults": dict(self.local_faults),
            "metrics": metrics_snap,
        }
