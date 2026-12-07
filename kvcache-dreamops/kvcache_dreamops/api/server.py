"""KVCache-DreamOps FastAPI 主服务：管理多进程远端 KV 节点与全套 API / 增强版 Trajectory UI."""

from __future__ import annotations

import socket
import subprocess
import sys
import time
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from kvcache_dreamops.chaos.fault_engine import ChaosFaultEngine
from kvcache_dreamops.config import AppConfig
from kvcache_dreamops.harness.copilot_agent import KVCacheCopilotHarness
from kvcache_dreamops.kvstore.inference_gateway import InferenceGateway
from kvcache_dreamops.kvstore.tiered_store import TieredKVCacheStore
from kvcache_dreamops.memory.dream_memory import DreamMemorySystem
from kvcache_dreamops.observability.otel_pipeline import (
    OTelPipeline,
    run_observability_overhead_benchmark,
)
from kvcache_dreamops.observability.trajectory_store import TrajectoryStore


def _port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.25):
            return True
    except OSError:
        return False


class RuntimeContext:
    """集中管理四级存储、独立远端进程、观测管道、故障引擎、Dream Memory 与 Copilot Harness."""

    def __init__(self, config: AppConfig | None = None) -> None:
        self.cfg = (config or AppConfig()).resolve_paths()
        self.remote_procs: list[subprocess.Popen[Any]] = []
        self.otel = OTelPipeline(self.cfg.observability)
        self.trajectory = TrajectoryStore(
            self.cfg.workspace_dir / "runtime_data/transcripts",
            session_id="kvcache-dreamops-main",
        )
        self.store = TieredKVCacheStore(self.cfg.storage, hbm_read_ms=self.cfg.compute.hbm_read_ms)
        self.gateway = InferenceGateway(self.store, self.cfg.compute, self.otel, self.trajectory)
        self.chaos = ChaosFaultEngine(self.store, self.gateway, self.trajectory)
        self.memory = DreamMemorySystem(self.cfg.memory, self.trajectory)
        self.copilot = KVCacheCopilotHarness(
            self.store, self.gateway, self.otel, self.trajectory, self.chaos, self.memory
        )

    def start_remote_nodes(self) -> None:
        for idx, (host, port) in enumerate(self.cfg.storage.remote_nodes):
            if _port_open(host, port):
                continue
            nid = f"remote-kv-{idx + 1}"
            proc = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "kvcache_dreamops.kvstore.remote_node",
                    "--host",
                    host,
                    "--port",
                    str(port),
                    "--node-id",
                    nid,
                ],
                cwd=str(self.cfg.workspace_dir),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            self.remote_procs.append(proc)

        # 等待所有独立 TCP 进程就绪
        deadline = time.time() + 5.0
        for host, port in self.cfg.storage.remote_nodes:
            while time.time() < deadline and not _port_open(host, port):
                time.sleep(0.05)

    def stop_remote_nodes(self) -> None:
        self.store.close()
        for p in self.remote_procs:
            if p.poll() is None:
                p.terminate()
                try:
                    p.wait(timeout=2.0)
                except subprocess.TimeoutExpired:
                    p.kill()
        self.remote_procs.clear()


runtime = RuntimeContext()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    runtime.start_remote_nodes()
    yield
    runtime.stop_remote_nodes()


app = FastAPI(title="KVCache-DreamOps", version="0.1.0", lifespan=lifespan)


class InferRequest(BaseModel):
    prompt: str
    output_tokens: int = 24
    prefix_group: str = "shared-prod-v1"


class InjectFaultRequest(BaseModel):
    fault_name: str
    auto_demote: bool = True


class BurstRequest(BaseModel):
    count: int = 4
    label: str = "burst"


class DiagnoseRequest(BaseModel):
    symptom: str = "TTFT spike / suspected KVCacheStore degradation"
    auto_remediate: bool = True
    inject_false_coldstart_note: bool = False
    use_llm: bool | None = None


class CompareExperimentRequest(BaseModel):
    fault_name: str = "remote_slow_disk_negative_gain"
    use_llm: bool | None = None


class IsolateNodeRequest(BaseModel):
    node_id: str
    isolate: bool = True


@app.get("/", response_class=HTMLResponse)
def serve_ui() -> HTMLResponse:
    html_path = Path(__file__).resolve().parent.parent / "web" / "index.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


@app.get("/api/health")
def get_health() -> dict[str, Any]:
    import os

    llm_configured = bool(os.getenv("DEEPSEEK_API_KEY") or os.getenv("OPENAI_API_KEY"))
    return {
        "status": "ok",
        "storage": runtime.store.health_check(),
        "otel": runtime.otel.stats(),
        "inference_window": runtime.gateway.recent_metrics_summary(window=20),
        "active_faults": runtime.chaos.active_faults,
        "llm": {
            "configured": llm_configured,
            "model": os.getenv("LLM_MODEL", "deepseek-chat") if llm_configured else "offline-deterministic",
        },
        "injected_memory": {
            k: v
            for k, v in runtime.memory.get_injected_context().items()
            if k != "content"
        },
    }


@app.post("/api/infer")
def run_infer(req: InferRequest) -> dict[str, Any]:
    summary = runtime.gateway.infer(
        req.prompt,
        output_tokens=req.output_tokens,
        prefix_group=req.prefix_group,
    )
    return asdict(summary)


@app.get("/api/trajectory")
def get_trajectory(
    limit: int = Query(default=300, ge=1, le=2000),
    search: str | None = None,
    lane: str | None = None,
    start_ms_min: float | None = None,
    start_ms_max: float | None = None,
) -> dict[str, Any]:
    return runtime.trajectory.list_events(
        limit=limit,
        search=search,
        lane=lane,
        start_ms_min=start_ms_min,
        start_ms_max=start_ms_max,
    )


@app.post("/api/trajectory/clear")
def clear_trajectory() -> dict[str, Any]:
    runtime.trajectory.clear_session()
    return {"ok": True}


@app.get("/api/otel/spans")
def get_otel_spans(limit: int = 120, trace_id: str | None = None) -> dict[str, Any]:
    return {
        "stats": runtime.otel.stats(),
        "spans": runtime.otel.get_recent_spans(limit=limit, trace_id=trace_id),
    }


@app.post("/api/otel/benchmark")
def run_otel_benchmark(iterations: int = 400) -> dict[str, Any]:
    return run_observability_overhead_benchmark(iterations=max(50, min(iterations, 2000)))


@app.get("/api/chaos/catalog")
def get_chaos_catalog() -> dict[str, Any]:
    return runtime.chaos.list_catalog()


@app.post("/api/chaos/warmup")
def warmup_cluster(rounds: int = 2) -> dict[str, Any]:
    return {"requests": runtime.chaos.warmup_shared_prefix(rounds=max(1, min(rounds, 10)))}


@app.post("/api/chaos/inject")
def inject_fault(req: InjectFaultRequest) -> dict[str, Any]:
    try:
        return runtime.chaos.inject_fault(req.fault_name, auto_demote=req.auto_demote)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/chaos/clear")
def clear_faults() -> dict[str, Any]:
    return runtime.chaos.clear_all_faults()


@app.post("/api/chaos/burst")
def run_burst(req: BurstRequest) -> dict[str, Any]:
    return runtime.chaos.run_workload_burst(count=max(1, min(req.count, 20)), label=req.label)


@app.post("/api/ops/isolate")
def isolate_node(req: IsolateNodeRequest) -> dict[str, Any]:
    try:
        return runtime.store.isolate_remote_node(req.node_id, isolate=req.isolate)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/ops/reset-cb")
def reset_cb() -> dict[str, Any]:
    return runtime.store.reset_circuit_breaker()


@app.post("/api/copilot/diagnose")
def copilot_diagnose(req: DiagnoseRequest) -> dict[str, Any]:
    return runtime.copilot.diagnose_and_heal(
        symptom=req.symptom,
        auto_remediate=req.auto_remediate,
        inject_false_coldstart_note=req.inject_false_coldstart_note,
        use_llm=req.use_llm,
    )


@app.post("/api/copilot/compare-experiment")
def copilot_compare_experiment(req: CompareExperimentRequest) -> dict[str, Any]:
    return runtime.copilot.run_dream_comparison_experiment(
        fault_name=req.fault_name,
        use_llm=req.use_llm,
    )


@app.get("/api/memory/snapshot")
def get_memory_snapshot() -> dict[str, Any]:
    return runtime.memory.snapshot()


@app.post("/api/memory/dream")
def trigger_dream() -> dict[str, Any]:
    return runtime.memory.run_dream_consolidation()


@app.get("/api/memory/search")
def search_memory(q: str = Query(..., min_length=1)) -> dict[str, Any]:
    return runtime.memory.search_memory_and_transcripts(q)


@app.post("/api/memory/reset")
def reset_memory() -> dict[str, Any]:
    runtime.memory.reset_memory()
    return {"ok": True}
