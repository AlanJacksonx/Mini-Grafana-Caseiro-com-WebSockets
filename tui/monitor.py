#!/usr/bin/env python3
"""
Mini-Grafana Pro — Terminal Network & System Dashboard (TUI)
Conecta-se ao WebSocket /ws/metrics do servidor FastAPI e renderiza
telemetria em tempo real no terminal usando Rich.
"""

import argparse
import asyncio
import json
import sys
from collections import deque
from datetime import datetime
from typing import Any, Deque, Dict, List, Optional
from urllib.parse import urlparse

import httpx
import websockets
from rich import box
from rich.console import Console, Group
from rich.layout import Layout
from rich.live import Live
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

SPARK_BLOCKS = "▁▂▃▄▅▆▇█"


def sparkline(values: Deque[float], width: int = 28) -> str:
    if not values:
        return "▁" * width
    data = list(values)[-width:]
    mx = max(data) if max(data) > 0 else 1.0
    chars = []
    for val in data:
        idx = int(round((max(0.0, val) / mx) * (len(SPARK_BLOCKS) - 1)))
        chars.append(SPARK_BLOCKS[min(len(SPARK_BLOCKS) - 1, max(0, idx))])
    if len(chars) < width:
        chars = ["▁"] * (width - len(chars)) + chars
    return "".join(chars)


def make_bar(percent: float, width: int = 20, warn: float = 65.0, crit: float = 85.0) -> Text:
    pct = max(0.0, min(100.0, float(percent)))
    filled = int(round((pct / 100.0) * width))
    empty = width - filled
    color = "bright_red" if pct >= crit else "dark_orange" if pct >= warn else "dodger_blue1"
    bar = Text()
    bar.append("█" * filled, style=color)
    bar.append("░" * empty, style="grey37")
    bar.append(f" {pct:5.1f}%", style=f"bold {color}")
    return bar


def format_uptime(total_seconds: Optional[int]) -> str:
    if total_seconds is None:
        return "--"
    days = total_seconds // 86400
    hours = (total_seconds % 86400) // 3600
    mins = (total_seconds % 3600) // 60
    secs = total_seconds % 60
    return f"{days}d {hours:02d}:{mins:02d}:{secs:02d}" if days > 0 else f"{hours:02d}:{mins:02d}:{secs:02d}"


def derive_http_base(ws_url: str) -> str:
    parsed = urlparse(ws_url)
    scheme = "https" if parsed.scheme == "wss" else "http"
    return f"{scheme}://{parsed.netloc}"


class TuiState:
    def __init__(self, ws_url: str) -> None:
        self.ws_url = ws_url
        self.http_base = derive_http_base(ws_url)
        self.connected = False
        self.sysinfo: Dict[str, Any] = {}
        self.latest: Dict[str, Any] = {}
        self.alerts: List[Dict[str, Any]] = []
        self.rx_history: Deque[float] = deque(maxlen=32)
        self.tx_history: Deque[float] = deque(maxlen=32)
        self.frames_received = 0

    async def fetch_initial_metadata(self) -> None:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                r_info = await client.get(f"{self.http_base}/api/sysinfo")
                if r_info.status_code == 200:
                    self.sysinfo = r_info.json()
                r_alerts = await client.get(f"{self.http_base}/api/alerts")
                if r_alerts.status_code == 200:
                    self.alerts = r_alerts.json().get("alerts", [])[:15]
        except Exception:
            pass

    def apply_snapshot(self, data: Dict[str, Any]) -> None:
        self.latest = data
        self.frames_received += 1
        self.rx_history.append(float(data.get("net_rx", 0.0)))
        self.tx_history.append(float(data.get("net_tx", 0.0)))
        new_alerts = data.get("new_alerts") or []
        if new_alerts:
            self.alerts = list(reversed(new_alerts)) + self.alerts
            self.alerts = self.alerts[:15]


def build_header(state: TuiState) -> Panel:
    host = state.sysinfo.get("hostname", "--")
    os_name = state.sysinfo.get("os", "--")
    arch = state.sysinfo.get("architecture", "")
    ip = state.sysinfo.get("local_ip", "--")
    uptime = format_uptime(state.latest.get("uptime"))

    status = Text("● LIVE (1s)", style="bold green") if state.connected else Text("✕ RECONECTANDO...", style="bold red")

    line = Text()
    line.append(" Mini-Grafana ", style="bold white on dark_orange")
    line.append(" PRO TUI ", style="bold black on orange1")
    line.append(f"  Host: {host}  |  SO: {os_name} {arch}  |  IP: {ip}  |  Uptime: ", style="grey82")
    line.append(uptime, style="bold green")
    line.append("  |  ", style="grey50")
    line.append(status)

    return Panel(line, box=box.ROUNDED, border_style="bright_black", padding=(0, 1))


def build_resources_panel(state: TuiState) -> Panel:
    m = state.latest
    tbl = Table.grid(expand=True, padding=(0, 1))
    tbl.add_column("Metric", width=11, style="bold grey82")
    tbl.add_column("Bar", ratio=1)
    tbl.add_column("Detail", justify="right", style="grey70")

    cpu = float(m.get("cpu", 0.0))
    freq = int(round(float(m.get("cpu_freq_mhz", 0.0))))
    ram = float(m.get("ram", 0.0))
    ram_used = float(m.get("ram_used_gb", 0.0))
    ram_total = float(m.get("ram_total_gb", 0.0))
    swap = float(m.get("swap", 0.0))
    disk = float(m.get("disk_percent", 0.0))
    disk_r = float(m.get("disk_read", 0.0))
    disk_w = float(m.get("disk_write", 0.0))

    tbl.add_row("CPU Total", make_bar(cpu), f"{freq} MHz" if freq else "-- MHz")
    tbl.add_row("RAM", make_bar(ram), f"{ram_used:.1f}/{ram_total:.1f} GB")
    tbl.add_row("Swap", make_bar(swap, warn=50, crit=80), f"{swap:.1f}%")
    tbl.add_row("Disco", make_bar(disk, warn=75, crit=90), f"R:{disk_r:.1f} W:{disk_w:.1f} MB/s")

    cores: List[float] = m.get("cpu_per_core") or []
    core_lines: List[Text] = []
    if cores:
        header_c = Text("\nCarga por Núcleo / Thread:", style="bold cyan")
        core_lines.append(header_c)
        row_text = Text()
        for idx, val in enumerate(cores):
            color = "bright_red" if val > 80 else "dark_orange" if val > 50 else "dodger_blue1"
            blocks = int(round((min(100.0, max(0.0, val)) / 100.0) * 6))
            row_text.append(f"C{idx:<2} ", style="grey70")
            row_text.append("█" * blocks + "░" * (6 - blocks), style=color)
            row_text.append(f" {val:4.0f}%  ", style=f"bold {color}")
            if (idx + 1) % 3 == 0:
                core_lines.append(row_text)
                row_text = Text()
        if len(row_text) > 0:
            core_lines.append(row_text)

    return Panel(
        Group(tbl, *core_lines),
        title="[bold dodger_blue1]Recursos de Hardware[/]",
        border_style="bright_black",
        box=box.ROUNDED,
    )


def build_network_panel(state: TuiState) -> Panel:
    m = state.latest
    rx = float(m.get("net_rx", 0.0))
    tx = float(m.get("net_tx", 0.0))
    sess_rx = float(m.get("net_session_rx_mb", 0.0))
    sess_tx = float(m.get("net_session_tx_mb", 0.0))
    errs = int(m.get("net_errors_total", 0))
    drops = int(m.get("net_drops_total", 0))

    ping_cf = m.get("ping_cf")
    ping_gg = m.get("ping_google")
    jitter = float(m.get("ping_jitter_ms", 0.0))
    loss = float(m.get("ping_packet_loss_pct", 0.0))

    conns = (m.get("network_connections") or {}).get("counts") or {}
    estab = int(conns.get("established", 0))
    listen = int(conns.get("listen", 0))

    summary = Table.grid(expand=True, padding=(0, 1))
    summary.add_column("Label", style="bold grey82")
    summary.add_column("Spark", ratio=1)
    summary.add_column("Value", justify="right")

    summary.add_row(
        Text("↓ RX", style="bold green"),
        Text(sparkline(state.rx_history), style="green"),
        Text(f"{rx:7.1f} KB/s  (Sess: {sess_rx:.2f} MB)", style="bold green"),
    )
    summary.add_row(
        Text("↑ TX", style="bold dark_orange"),
        Text(sparkline(state.tx_history), style="dark_orange"),
        Text(f"{tx:7.1f} KB/s  (Sess: {sess_tx:.2f} MB)", style="bold dark_orange"),
    )

    icmp_line = Text()
    icmp_line.append("\nICMP  1.1.1.1: ", style="bold grey82")
    icmp_line.append(
        f"{ping_cf:.1f} ms" if ping_cf is not None else "✕ Timeout",
        style="bold cyan" if ping_cf is not None else "bold red",
    )
    icmp_line.append("  |  8.8.8.8: ", style="bold grey82")
    icmp_line.append(
        f"{ping_gg:.1f} ms" if ping_gg is not None else "✕ Timeout",
        style="bold yellow" if ping_gg is not None else "bold red",
    )
    icmp_line.append(f"  |  Jitter: {jitter:.2f} ms  |  Perda: ", style="grey82")
    icmp_line.append(f"{loss:.1f}%", style="bold red" if loss > 5 else "bold green")
    icmp_line.append(f"\nTCP   ESTAB: {estab}  |  LISTEN: {listen}  |  Err/Drop: {errs}/{drops}\n", style="grey74")

    if_table = Table(box=box.SIMPLE_HEAD, expand=True, padding=(0, 1))
    if_table.add_column("Interface", style="white", no_wrap=True, max_width=18)
    if_table.add_column("IPv4", style="cyan", no_wrap=True)
    if_table.add_column("St", justify="center")
    if_table.add_column("RX KB/s", justify="right", style="green")
    if_table.add_column("TX KB/s", justify="right", style="dark_orange")

    interfaces = (m.get("network_interfaces") or [])[:5]
    if not interfaces:
        if_table.add_row("--", "--", "--", "0.0", "0.0")
    else:
        for iface in interfaces:
            st = Text("UP", style="bold green") if iface.get("is_up") else Text("DN", style="bold red")
            if_table.add_row(
                str(iface.get("name", "--"))[:18],
                str(iface.get("ipv4", "--")),
                st,
                f"{float(iface.get('rx_kbps', 0.0)):.1f}",
                f"{float(iface.get('tx_kbps', 0.0)):.1f}",
            )

    return Panel(
        Group(summary, icmp_line, if_table),
        title="[bold cyan]Rede, Sonda ICMP & Interfaces[/]",
        border_style="bright_black",
        box=box.ROUNDED,
    )


def build_processes_panel(state: TuiState) -> Panel:
    tbl = Table(box=box.SIMPLE_HEAD, expand=True, padding=(0, 1))
    tbl.add_column("PID", style="grey70", justify="right", width=7)
    tbl.add_column("Processo", style="white", ratio=1, no_wrap=True)
    tbl.add_column("CPU %", justify="right", width=8)
    tbl.add_column("RAM %", justify="right", width=8)

    procs = (state.latest.get("processes") or [])[:7]
    if not procs:
        tbl.add_row("--", "Aguardando telemetria...", "--", "--")
    else:
        for p in procs:
            cpu_v = float(p.get("cpu", 0.0))
            ram_v = float(p.get("ram", 0.0))
            cpu_style = "bold red" if cpu_v > 50 else "bold dark_orange" if cpu_v > 20 else "white"
            ram_style = "bold magenta" if ram_v > 10 else "white"
            tbl.add_row(
                str(p.get("pid", 0)),
                str(p.get("name", "unknown"))[:26],
                Text(f"{cpu_v:.1f}%", style=cpu_style),
                Text(f"{ram_v:.1f}%", style=ram_style),
            )

    return Panel(
        tbl,
        title="[bold green]Top Processos (CPU / RAM)[/]",
        border_style="bright_black",
        box=box.ROUNDED,
    )


def build_alerts_panel(state: TuiState) -> Panel:
    if not state.alerts:
        body: Any = Text("\nNenhum alerta registrado.", style="grey62")
    else:
        lines: List[Text] = []
        for a in state.alerts[:7]:
            sev = str(a.get("severity", "warning")).lower()
            is_crit = sev == "critical"
            badge = "🔴 CRITICAL" if is_crit else "⚠️ WARNING"
            style = "bold red" if is_crit else "bold yellow"
            ts_str = datetime.fromtimestamp(float(a.get("ts", 0))).strftime("%H:%M:%S")
            t = Text()
            t.append(f"[{ts_str}] ", style="grey62")
            t.append(f"{badge} ", style=style)
            t.append(f"{a.get('metric', '')}: ", style="bold white")
            t.append(str(a.get("message", "")), style="grey85")
            lines.append(t)
        body = Group(*lines)

    return Panel(
        body,
        title=f"[bold red]Log de Alertas ({len(state.alerts)})[/]",
        border_style="bright_black",
        box=box.ROUNDED,
    )


def render_layout(state: TuiState) -> Layout:
    layout = Layout(name="root")
    layout.split_column(
        Layout(name="header", size=3),
        Layout(name="middle", ratio=3),
        Layout(name="bottom", ratio=2),
    )
    layout["middle"].split_row(
        Layout(name="resources", ratio=1),
        Layout(name="network", ratio=1),
    )
    layout["bottom"].split_row(
        Layout(name="processes", ratio=1),
        Layout(name="alerts", ratio=1),
    )

    layout["header"].update(build_header(state))
    layout["resources"].update(build_resources_panel(state))
    layout["network"].update(build_network_panel(state))
    layout["processes"].update(build_processes_panel(state))
    layout["alerts"].update(build_alerts_panel(state))
    return layout


async def run_tui(ws_url: str, max_frames: int = 0) -> int:
    state = TuiState(ws_url)
    console = Console()
    use_screen = max_frames == 0

    with Live(render_layout(state), console=console, refresh_per_second=4, screen=use_screen) as live:
        while True:
            try:
                await state.fetch_initial_metadata()
                async with websockets.connect(ws_url, open_timeout=5) as ws:
                    state.connected = True
                    live.update(render_layout(state))
                    async for raw in ws:
                        data = json.loads(raw)
                        state.apply_snapshot(data)
                        live.update(render_layout(state))
                        if max_frames > 0 and state.frames_received >= max_frames:
                            return 0
            except asyncio.CancelledError:
                return 0
            except Exception:
                state.connected = False
                live.update(render_layout(state))
                if max_frames > 0:
                    return 1
                await asyncio.sleep(2.0)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Mini-Grafana Pro — Dashboard de Rede no Terminal (TUI)"
    )
    parser.add_argument(
        "--url",
        default="ws://localhost:8000/ws/metrics",
        help="URL WebSocket do servidor Mini-Grafana Pro (padrão: ws://localhost:8000/ws/metrics)",
    )
    parser.add_argument(
        "--frames",
        type=int,
        default=0,
        help="Número de frames para renderizar antes de encerrar (0 = contínuo)",
    )
    args = parser.parse_args()

    try:
        code = asyncio.run(run_tui(args.url, max_frames=args.frames))
        sys.exit(code)
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
