import asyncio
import os
import platform
import re
import socket
import subprocess
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple

import psutil

PING_REGEX = re.compile(r"(?:tempo|time)[=<](\d+(?:\.\d+)?)\s*ms", re.IGNORECASE)
IS_WINDOWS = platform.system().lower() == "windows"


def _get_local_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        try:
            return socket.gethostbyname(socket.gethostname())
        except OSError:
            return "127.0.0.1"


def get_system_info() -> Dict[str, Any]:
    """Return static host metadata."""
    return {
        "hostname": socket.gethostname(),
        "os": f"{platform.system()} {platform.release()}",
        "os_version": platform.version(),
        "architecture": platform.machine(),
        "physical_cores": psutil.cpu_count(logical=False) or 0,
        "logical_cores": psutil.cpu_count(logical=True) or 1,
        "local_ip": _get_local_ip(),
        "boot_time": psutil.boot_time(),
    }


def _ping_host_sync(host: str, cmd: List[str], timeout: float, creationflags: int) -> Optional[float]:
    """Fallback synchronous ICMP ping run in a worker thread (for Windows SelectorEventLoop)."""
    try:
        kwargs: Dict[str, Any] = {
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "timeout": timeout + 0.6,
        }
        if IS_WINDOWS and creationflags:
            kwargs["creationflags"] = creationflags

        result = subprocess.run(cmd, **kwargs)
        if result.returncode != 0:
            return None

        output = result.stdout.decode("utf-8", errors="ignore")
        match = PING_REGEX.search(output)
        if not match:
            return None
        return round(float(match.group(1)), 1)
    except (subprocess.TimeoutExpired, OSError, ValueError):
        return None


async def ping_host(host: str, timeout: float = 0.9) -> Optional[float]:
    """Run an asynchronous ICMP ping and extract latency in ms."""
    if IS_WINDOWS:
        timeout_ms = str(max(200, int(timeout * 1000)))
        cmd = ["ping", "-n", "1", "-w", timeout_ms, host]
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    else:
        timeout_s = str(max(1, int(round(timeout))))
        cmd = ["ping", "-c", "1", "-W", timeout_s, host]
        creationflags = 0

    proc: Optional[asyncio.subprocess.Process] = None
    try:
        kwargs: Dict[str, Any] = {
            "stdout": asyncio.subprocess.PIPE,
            "stderr": asyncio.subprocess.PIPE,
        }
        if IS_WINDOWS and creationflags:
            kwargs["creationflags"] = creationflags

        proc = await asyncio.create_subprocess_exec(*cmd, **kwargs)
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout + 0.6)
        if proc.returncode != 0:
            return None

        output = stdout.decode("utf-8", errors="ignore")
        match = PING_REGEX.search(output)
        if not match:
            return None
        return round(float(match.group(1)), 1)
    except NotImplementedError:
        return await asyncio.to_thread(_ping_host_sync, host, cmd, timeout, creationflags)
    except (asyncio.TimeoutError, OSError, ValueError):
        if proc is not None and proc.returncode is None:
            try:
                proc.kill()
                await proc.wait()
            except Exception:
                pass
        return None


def _compute_icmp_stats(samples: Deque[Optional[float]]) -> Tuple[float, float]:
    """Return (jitter_ms, packet_loss_pct) over the rolling window."""
    if not samples:
        return 0.0, 0.0

    total = len(samples)
    lost = sum(1 for v in samples if v is None)
    loss_pct = round((lost / total) * 100.0, 1)

    valid = [v for v in samples if v is not None]
    if len(valid) < 2:
        return 0.0, loss_pct

    diffs = [abs(valid[i] - valid[i - 1]) for i in range(1, len(valid))]
    jitter_ms = round(sum(diffs) / len(diffs), 2)
    return jitter_ms, loss_pct


class SystemCollector:
    """Collects host hardware telemetry, network interfaces/connections, processes, and ICMP stats."""

    def __init__(self) -> None:
        self.boot_time = psutil.boot_time()
        self.logical_cores = psutil.cpu_count(logical=True) or 1
        self.disk_mount = self._resolve_primary_disk()

        # Rolling 60s ICMP windows
        self._ping_cf_history: Deque[Optional[float]] = deque(maxlen=60)
        self._ping_google_history: Deque[Optional[float]] = deque(maxlen=60)

        # Prime psutil counters so first real tick has valid deltas
        psutil.cpu_percent(interval=None)
        psutil.cpu_percent(interval=None, percpu=True)
        try:
            self._last_net = psutil.net_io_counters()
        except Exception:
            self._last_net = None
        try:
            self._last_pernic = psutil.net_io_counters(pernic=True)
        except Exception:
            self._last_pernic = {}
        try:
            self._last_disk = psutil.disk_io_counters()
        except Exception:
            self._last_disk = None

        self._session_rx_bytes = 0
        self._session_tx_bytes = 0
        self._last_ts = time.monotonic()

        # Prime per-process CPU tracking
        for proc in psutil.process_iter(attrs=["pid", "name"]):
            try:
                proc.cpu_percent(interval=None)
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                pass

    @staticmethod
    def _resolve_primary_disk() -> str:
        if IS_WINDOWS:
            system_drive = os.environ.get("SystemDrive", "C:")
            return f"{system_drive}\\"
        return "/"

    def _collect_top_processes(self, limit: int = 8) -> List[Dict[str, Any]]:
        processes: List[Dict[str, Any]] = []
        for proc in psutil.process_iter(attrs=["pid", "name", "cpu_percent", "memory_percent"]):
            try:
                info = proc.info
                pid = info.get("pid", 0)
                name = info.get("name") or "unknown"
                if pid == 0 or name.lower() in ("system idle process", "idle"):
                    continue

                raw_cpu = info.get("cpu_percent") or 0.0
                norm_cpu = min(100.0, round(raw_cpu / self.logical_cores, 1))
                ram_pct = round(info.get("memory_percent") or 0.0, 1)

                processes.append(
                    {
                        "pid": pid,
                        "name": name,
                        "cpu": norm_cpu,
                        "ram": ram_pct,
                    }
                )
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue

        processes.sort(key=lambda p: (p["cpu"], p["ram"]), reverse=True)
        return processes[:limit]

    def _collect_network_interfaces(self, dt: float) -> List[Dict[str, Any]]:
        try:
            addrs = psutil.net_if_addrs()
            stats = psutil.net_if_stats()
            pernic = psutil.net_io_counters(pernic=True)
        except Exception:
            return []

        interfaces: List[Dict[str, Any]] = []
        for name, stat in stats.items():
            ipv4 = "--"
            for addr in addrs.get(name, []):
                if addr.family == socket.AF_INET:
                    ipv4 = addr.address
                    break

            io_curr = pernic.get(name)
            io_prev = self._last_pernic.get(name)

            if io_curr is not None and io_prev is not None:
                rx_kbps = round(max(0, io_curr.bytes_recv - io_prev.bytes_recv) / dt / 1024.0, 2)
                tx_kbps = round(max(0, io_curr.bytes_sent - io_prev.bytes_sent) / dt / 1024.0, 2)
            else:
                rx_kbps = 0.0
                tx_kbps = 0.0

            errin = int(io_curr.errin) if io_curr else 0
            errout = int(io_curr.errout) if io_curr else 0
            dropin = int(io_curr.dropin) if io_curr else 0
            dropout = int(io_curr.dropout) if io_curr else 0

            # Include interfaces that are UP or have an IPv4 or active counters
            if not stat.isup and ipv4 == "--" and rx_kbps == 0.0 and tx_kbps == 0.0:
                continue

            interfaces.append(
                {
                    "name": name,
                    "ipv4": ipv4,
                    "is_up": bool(stat.isup),
                    "speed_mbps": int(stat.speed or 0),
                    "rx_kbps": rx_kbps,
                    "tx_kbps": tx_kbps,
                    "errin": errin,
                    "errout": errout,
                    "dropin": dropin,
                    "dropout": dropout,
                }
            )

        self._last_pernic = pernic
        interfaces.sort(
            key=lambda x: (
                x["is_up"],
                x["ipv4"] != "--" and not x["ipv4"].startswith("127."),
                x["rx_kbps"] + x["tx_kbps"],
            ),
            reverse=True,
        )
        return interfaces[:10]

    def _collect_network_connections(self) -> Dict[str, Any]:
        counts = {"established": 0, "listen": 0, "time_wait": 0, "total": 0}
        grouped: Dict[Tuple[str, int, str], Dict[str, Any]] = {}
        pid_names: Dict[int, str] = {}

        try:
            conns = psutil.net_connections(kind="inet")
        except (psutil.AccessDenied, PermissionError, OSError):
            return {"counts": counts, "top": []}

        for conn in conns:
            status = (conn.status or "NONE").upper()
            counts["total"] += 1
            if status == "ESTABLISHED":
                counts["established"] += 1
            elif status == "LISTEN":
                counts["listen"] += 1
            elif status == "TIME_WAIT":
                counts["time_wait"] += 1

            if status not in ("LISTEN", "ESTABLISHED"):
                continue

            laddr = conn.laddr
            if not laddr:
                continue
            port = int(laddr.port)
            local_ip = laddr.ip
            pid = conn.pid or 0

            if pid and pid not in pid_names:
                try:
                    pid_names[pid] = psutil.Process(pid).name()
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                    pid_names[pid] = f"pid:{pid}"
            proc_name = pid_names.get(pid, "system")

            key = (status, port, proc_name)
            if key not in grouped:
                grouped[key] = {
                    "status": status,
                    "port": port,
                    "local_addr": f"{local_ip}:{port}",
                    "process": proc_name,
                    "pid": pid,
                    "count": 1,
                }
            else:
                grouped[key]["count"] += 1

        top = sorted(
            grouped.values(),
            key=lambda item: (item["status"] == "LISTEN", item["count"], -item["port"]),
            reverse=True,
        )[:10]

        return {"counts": counts, "top": top}

    async def collect(self) -> Dict[str, Any]:
        """Collect all system metrics, network telemetry, and parallel ICMP latency probes."""
        ping_cf_task = asyncio.create_task(ping_host("1.1.1.1"))
        ping_google_task = asyncio.create_task(ping_host("8.8.8.8"))

        now_wall = time.time()
        now_mono = time.monotonic()
        dt = max(0.1, now_mono - self._last_ts)

        # CPU
        cpu_total = round(psutil.cpu_percent(interval=None), 1)
        cpu_per_core = [round(c, 1) for c in psutil.cpu_percent(interval=None, percpu=True)]
        try:
            freq = psutil.cpu_freq()
            cpu_freq_mhz = round(freq.current, 0) if freq and freq.current else 0.0
        except Exception:
            cpu_freq_mhz = 0.0

        # Memory & Swap
        vm = psutil.virtual_memory()
        try:
            swap = psutil.swap_memory()
            swap_percent = round(swap.percent, 1)
        except Exception:
            swap_percent = 0.0
        ram_percent = round(vm.percent, 1)
        ram_used_gb = round(vm.used / (1024 ** 3), 2)
        ram_total_gb = round(vm.total / (1024 ** 3), 2)

        # Disk usage & I/O (MB/s)
        disk_usage = psutil.disk_usage(self.disk_mount)
        disk_percent = round(disk_usage.percent, 1)
        disk_used_gb = round(disk_usage.used / (1024 ** 3), 2)
        disk_total_gb = round(disk_usage.total / (1024 ** 3), 2)

        try:
            curr_disk = psutil.disk_io_counters()
        except Exception:
            curr_disk = None
        if curr_disk is not None and self._last_disk is not None:
            read_delta = max(0, curr_disk.read_bytes - self._last_disk.read_bytes)
            write_delta = max(0, curr_disk.write_bytes - self._last_disk.write_bytes)
            disk_read_mbs = round((read_delta / dt) / (1024 ** 2), 2)
            disk_write_mbs = round((write_delta / dt) / (1024 ** 2), 2)
        else:
            disk_read_mbs = 0.0
            disk_write_mbs = 0.0
        self._last_disk = curr_disk

        # Network I/O (KB/s), session totals, errors/drops
        try:
            curr_net = psutil.net_io_counters()
        except Exception:
            curr_net = None
        if curr_net is not None and self._last_net is not None:
            rx_delta = max(0, curr_net.bytes_recv - self._last_net.bytes_recv)
            tx_delta = max(0, curr_net.bytes_sent - self._last_net.bytes_sent)
            self._session_rx_bytes += rx_delta
            self._session_tx_bytes += tx_delta
            net_rx_kbs = round((rx_delta / dt) / 1024.0, 2)
            net_tx_kbs = round((tx_delta / dt) / 1024.0, 2)
        else:
            net_rx_kbs = 0.0
            net_tx_kbs = 0.0

        net_errors_total = int(curr_net.errin + curr_net.errout) if curr_net else 0
        net_drops_total = int(curr_net.dropin + curr_net.dropout) if curr_net else 0
        net_session_rx_mb = round(self._session_rx_bytes / (1024 ** 2), 2)
        net_session_tx_mb = round(self._session_tx_bytes / (1024 ** 2), 2)
        self._last_net = curr_net

        # Detailed network interfaces & connections
        network_interfaces = self._collect_network_interfaces(dt)
        network_connections = self._collect_network_connections()
        self._last_ts = now_mono

        # Processes & Uptime
        top_processes = self._collect_top_processes(limit=8)
        uptime_seconds = max(0, int(now_wall - self.boot_time))

        # Await parallel ICMP pings & update rolling 60s stats
        ping_cf, ping_google = await asyncio.gather(ping_cf_task, ping_google_task)
        self._ping_cf_history.append(ping_cf)
        self._ping_google_history.append(ping_google)

        cf_jitter, cf_loss = _compute_icmp_stats(self._ping_cf_history)
        google_jitter, google_loss = _compute_icmp_stats(self._ping_google_history)
        ping_jitter_ms = round((cf_jitter + google_jitter) / 2.0, 2)
        ping_packet_loss_pct = round((cf_loss + google_loss) / 2.0, 1)

        return {
            "ts": now_wall,
            "cpu": cpu_total,
            "cpu_per_core": cpu_per_core,
            "cpu_freq_mhz": cpu_freq_mhz,
            "ram": ram_percent,
            "ram_used_gb": ram_used_gb,
            "ram_total_gb": ram_total_gb,
            "swap": swap_percent,
            "disk_percent": disk_percent,
            "disk_used_gb": disk_used_gb,
            "disk_total_gb": disk_total_gb,
            "disk_read": disk_read_mbs,
            "disk_write": disk_write_mbs,
            "net_rx": net_rx_kbs,
            "net_tx": net_tx_kbs,
            "net_session_rx_mb": net_session_rx_mb,
            "net_session_tx_mb": net_session_tx_mb,
            "net_errors_total": net_errors_total,
            "net_drops_total": net_drops_total,
            "ping_cf": ping_cf,
            "ping_google": ping_google,
            "ping_cf_jitter": cf_jitter,
            "ping_google_jitter": google_jitter,
            "ping_jitter_ms": ping_jitter_ms,
            "ping_cf_loss_pct": cf_loss,
            "ping_google_loss_pct": google_loss,
            "ping_packet_loss_pct": ping_packet_loss_pct,
            "network_interfaces": network_interfaces,
            "network_connections": network_connections,
            "uptime": uptime_seconds,
            "processes": top_processes,
        }
