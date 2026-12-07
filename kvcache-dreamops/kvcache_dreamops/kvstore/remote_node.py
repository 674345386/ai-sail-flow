"""独立进程运行的真实 TCP Remote KVCacheStore 节点.

协议帧格式（真实二进制 + JSON 头，避免纯 JSON base64 膨胀）：
[4 bytes uint32 big-endian header_len][JSON header bytes][optional raw binary payload]
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import socket
import struct
import sys
import threading
import time
from collections import OrderedDict
from typing import Any


def _recv_exact(conn: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = conn.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("peer closed connection")
        buf.extend(chunk)
    return bytes(buf)


def send_frame(conn: socket.socket, header: dict[str, Any], payload: bytes = b"") -> None:
    header["payload_len"] = len(payload)
    hbytes = json.dumps(header, separators=(",", ":")).encode("utf-8")
    conn.sendall(struct.pack("!I", len(hbytes)) + hbytes)
    if payload:
        conn.sendall(payload)


def recv_frame(conn: socket.socket) -> tuple[dict[str, Any], bytes]:
    raw_len = _recv_exact(conn, 4)
    (hlen,) = struct.unpack("!I", raw_len)
    hbytes = _recv_exact(conn, hlen)
    header = json.loads(hbytes.decode("utf-8"))
    plen = int(header.get("payload_len", 0))
    payload = _recv_exact(conn, plen) if plen > 0 else b""
    return header, payload


class RemoteKVNodeServer:
    """单节点远端 KV 存储进程，支持真实 TCP 传输与动态故障注入."""

    def __init__(self, host: str, port: int, node_id: str, max_blocks: int = 512) -> None:
        self.host = host
        self.port = port
        self.node_id = node_id
        self.max_blocks = max_blocks
        self._lock = threading.Lock()
        self._blocks: OrderedDict[str, bytes] = OrderedDict()
        self._faults: dict[str, Any] = {
            "down": False,
            "extra_read_delay_ms": 0.0,
            "bandwidth_mbps": 0.0,  # 0 表示不限速
            "drop_rate": 0.0,
            "hang_reads": False,
        }
        self._stats: dict[str, Any] = {
            "gets": 0,
            "puts": 0,
            "hits": 0,
            "misses": 0,
            "evictions": 0,
            "bytes_sent": 0,
            "bytes_recv": 0,
            "errors": 0,
            "started_at": time.time(),
        }
        self._stop_event = threading.Event()
        self._sock: socket.socket | None = None

    def start(self) -> None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((self.host, self.port))
        sock.listen(128)
        sock.settimeout(0.5)
        self._sock = sock
        print(
            f"[RemoteKVNode:{self.node_id}] listening on {self.host}:{self.port} (pid={os.getpid()})",
            flush=True,
        )

        while not self._stop_event.is_set():
            try:
                conn, _addr = sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            t = threading.Thread(target=self._handle_conn, args=(conn,), daemon=True)
            t.start()

        try:
            sock.close()
        except OSError:
            pass

    def stop(self) -> None:
        self._stop_event.set()
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass

    def _apply_transfer_throttling(self, num_bytes: int) -> None:
        bw = float(self._faults.get("bandwidth_mbps", 0.0))
        if bw > 0 and num_bytes > 0:
            # 真实带宽限速：按字节数 / (Mbps * 125000 B/s) 计算传输耗时
            delay_s = num_bytes / (bw * 125_000.0)
            time.sleep(min(delay_s, 2.0))

    def _handle_conn(self, conn: socket.socket) -> None:
        conn.settimeout(5.0)
        try:
            while not self._stop_event.is_set():
                try:
                    header, payload = recv_frame(conn)
                except (ConnectionError, socket.timeout, OSError):
                    break

                op = header.get("op", "")
                if op == "SET_FAULT":
                    with self._lock:
                        for k, v in header.get("faults", {}).items():
                            if k in self._faults:
                                self._faults[k] = v
                    send_frame(conn, {"ok": True, "node_id": self.node_id, "faults": dict(self._faults)})
                    continue

                if op == "CLEAR_FAULTS":
                    with self._lock:
                        self._faults = {
                            "down": False,
                            "extra_read_delay_ms": 0.0,
                            "bandwidth_mbps": 0.0,
                            "drop_rate": 0.0,
                            "hang_reads": False,
                        }
                    send_frame(conn, {"ok": True, "node_id": self.node_id, "faults": dict(self._faults)})
                    continue

                if op == "STATS":
                    with self._lock:
                        snap = {
                            "ok": True,
                            "node_id": self.node_id,
                            "pid": os.getpid(),
                            "blocks": len(self._blocks),
                            "max_blocks": self.max_blocks,
                            "utilization": round(len(self._blocks) / max(1, self.max_blocks), 4),
                            "faults": dict(self._faults),
                            "stats": dict(self._stats),
                        }
                    send_frame(conn, snap)
                    continue

                # 节点宕机故障：直接拒绝业务请求
                if self._faults.get("down"):
                    with self._lock:
                        self._stats["errors"] += 1
                    send_frame(conn, {"ok": False, "error": f"node {self.node_id} unavailable (injected down)"})
                    continue

                if op == "PING":
                    send_frame(conn, {"ok": True, "node_id": self.node_id, "ts": time.time()})
                elif op == "EXISTS":
                    key = header.get("key", "")
                    with self._lock:
                        exists = key in self._blocks
                    send_frame(conn, {"ok": True, "exists": exists, "node_id": self.node_id})
                elif op == "PUT":
                    key = header.get("key", "")
                    self._apply_transfer_throttling(len(payload))
                    evicted = 0
                    with self._lock:
                        self._stats["puts"] += 1
                        self._stats["bytes_recv"] += len(payload)
                        if key in self._blocks:
                            self._blocks.move_to_end(key)
                            self._blocks[key] = payload
                        else:
                            self._blocks[key] = payload
                            while len(self._blocks) > self.max_blocks:
                                self._blocks.popitem(last=False)
                                self._stats["evictions"] += 1
                                evicted += 1
                    send_frame(conn, {"ok": True, "node_id": self.node_id, "evicted": evicted})
                elif op == "GET":
                    key = header.get("key", "")
                    if self._faults.get("hang_reads"):
                        # 模拟真实读挂起导致客户端超时
                        time.sleep(0.55)
                        with self._lock:
                            self._stats["errors"] += 1
                        send_frame(conn, {"ok": False, "error": "read hang timeout"})
                        continue

                    extra_ms = float(self._faults.get("extra_read_delay_ms", 0.0))
                    if extra_ms > 0:
                        time.sleep(extra_ms / 1000.0)

                    with self._lock:
                        self._stats["gets"] += 1
                        data = self._blocks.get(key)
                        if data is not None:
                            self._blocks.move_to_end(key)
                            self._stats["hits"] += 1
                            self._stats["bytes_sent"] += len(data)
                        else:
                            self._stats["misses"] += 1

                    if data is None:
                        send_frame(conn, {"ok": False, "hit": False, "node_id": self.node_id})
                    else:
                        self._apply_transfer_throttling(len(data))
                        send_frame(conn, {"ok": True, "hit": True, "node_id": self.node_id}, data)
                else:
                    send_frame(conn, {"ok": False, "error": f"unknown op: {op}"})
        finally:
            try:
                conn.close()
            except OSError:
                pass


def main() -> None:
    parser = argparse.ArgumentParser(description="Remote TCP KVCacheStore Node Process")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--node-id", required=True)
    parser.add_argument("--max-blocks", type=int, default=512)
    args = parser.parse_args()

    srv = RemoteKVNodeServer(args.host, args.port, args.node_id, args.max_blocks)

    def _sig_handler(_signum: int, _frame: Any) -> None:
        srv.stop()
        sys.exit(0)

    signal.signal(signal.SIGTERM, _sig_handler)
    signal.signal(signal.SIGINT, _sig_handler)
    srv.start()


if __name__ == "__main__":
    main()
