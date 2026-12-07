"""系统全局配置：分层存储参数、算力耗时模型、观测采样与 Dream Memory 阈值."""

from __future__ import annotations

from dataclasses import dataclass, field
import os
from pathlib import Path


def load_dotenv(env_path: Path | None = None) -> None:
    """轻量零依赖加载项目根目录 .env 文件到环境变量."""
    target = env_path or (Path(__file__).resolve().parent.parent / ".env")
    if not target.exists():
        return
    for raw in target.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


load_dotenv()


@dataclass
class StorageConfig:
    """四级存储容量与真实 I/O 参数."""

    block_size_tokens: int = 16
    block_payload_bytes: int = 32 * 1024  # 每个 KV Block 真实载荷 32KB（用于真实内存/磁盘/TCP 读写）
    hbm_max_blocks: int = 12              # L1 HBM 逻辑页表上限（较小以触发真实分层访问）
    dram_max_blocks: int = 48             # L2 Host DRAM 内存池上限
    nvme_max_blocks: int = 256            # L3 Local NVMe/Disk 上限
    nvme_dir: Path = field(default_factory=lambda: Path("runtime_data/nvme_blocks"))
    remote_nodes: list[tuple[str, int]] = field(
        default_factory=lambda: [("127.0.0.1", 19101), ("127.0.0.1", 19102)]
    )
    remote_timeout_ms: float = 180.0      # 远端读超时阈值（触发回退重算）
    nvme_io_workers: int = 4              # 磁盘异步 I/O 线程池大小


@dataclass
class ComputeModelConfig:
    """本地无 GPU 环境下的可复现算力耗时模型（基于 Token 长度建模 Prefill / Decode）."""

    # Prefill 耗时 ≈ prefill_base_ms + uncached_tokens * prefill_ms_per_token
    prefill_base_ms: float = 14.0
    prefill_ms_per_token: float = 0.22    # 512 uncached tokens ≈ 126ms Prefill
    # Decode 每 token 耗时（用于建模 TPOT）
    decode_ms_per_token: float = 3.2
    # HBM 本地命中时的微秒级读取开销（毫秒）
    hbm_read_ms: float = 0.35


@dataclass
class ObservabilityConfig:
    """低开销可观测与动态尾部采样配置."""

    enabled: bool = True
    otel_export_enabled: bool = True
    ring_buffer_capacity: int = 8192
    tail_sample_latency_ms: float = 80.0  # 超过该阈值的慢请求 100% 采样
    baseline_sample_rate: float = 0.25    # 正常请求采样率（演示模式下也可切到 1.0）
    force_sample_all_in_demo: bool = True


@dataclass
class DreamMemoryConfig:
    """Anthropic 四层 Agent Memory 与 Dreaming 约束."""

    root_dir: Path = field(default_factory=lambda: Path("runtime_data/memory"))
    # Claude Code 规范：顶层注入 MEMORY.md 严格不超过 200 行 / 25 KB
    injected_max_lines: int = 200
    injected_max_bytes: int = 25 * 1024


@dataclass
class AppConfig:
    workspace_dir: Path = field(
        default_factory=lambda: Path(
            os.getenv("KVCACHE_WORKSPACE_DIR", str(Path(__file__).resolve().parent.parent))
        )
    )
    storage: StorageConfig = field(default_factory=StorageConfig)
    compute: ComputeModelConfig = field(default_factory=ComputeModelConfig)
    observability: ObservabilityConfig = field(default_factory=ObservabilityConfig)
    memory: DreamMemoryConfig = field(default_factory=DreamMemoryConfig)
    api_host: str = "127.0.0.1"
    api_port: int = 18080

    def resolve_paths(self) -> "AppConfig":
        if not self.storage.nvme_dir.is_absolute():
            self.storage.nvme_dir = self.workspace_dir / self.storage.nvme_dir
        if not self.memory.root_dir.is_absolute():
            self.memory.root_dir = self.workspace_dir / self.memory.root_dir
        return self
