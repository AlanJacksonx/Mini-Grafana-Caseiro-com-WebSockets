import asyncio
import csv
import io
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.collector import SystemCollector, get_system_info
from backend.database import (
    cleanup_old_metrics,
    get_alerts,
    get_history,
    init_db,
    save_alert,
    save_metric,
)
from backend.notifier import send_discord_alert, send_discord_test

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
ANGULAR_DIST_DIR = BASE_DIR / "frontend" / "dist" / "frontend" / "browser"

ALERT_COOLDOWN_SECONDS = 15.0


class ThresholdConfig(BaseModel):
    cpu_max: float = Field(default=85.0, ge=1.0, le=100.0)
    ram_max: float = Field(default=85.0, ge=1.0, le=100.0)
    ping_max: float = Field(default=120.0, ge=1.0, le=5000.0)
    discord_webhook_url: str = Field(default="")


class WebhookTestRequest(BaseModel):
    discord_webhook_url: Optional[str] = None


class ConnectionManager:
    """Manages active WebSocket clients and broadcasts telemetry snapshots."""

    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        if not self.active_connections:
            return
        dead: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


class AlertEngine:
    """Evaluates telemetry against configurable thresholds with per-metric cooldown."""

    def __init__(self) -> None:
        self.thresholds: Dict[str, float] = {
            "cpu_max": 85.0,
            "ram_max": 85.0,
            "ping_max": 120.0,
        }
        self.discord_webhook_url: str = os.getenv("DISCORD_WEBHOOK_URL", "").strip()
        self._last_fired: Dict[str, float] = {}

    def update_thresholds(self, new_thresholds: ThresholdConfig) -> Dict[str, Any]:
        self.thresholds["cpu_max"] = float(new_thresholds.cpu_max)
        self.thresholds["ram_max"] = float(new_thresholds.ram_max)
        self.thresholds["ping_max"] = float(new_thresholds.ping_max)
        self.discord_webhook_url = (new_thresholds.discord_webhook_url or "").strip()
        return self.get_public_config()

    def get_public_config(self) -> Dict[str, Any]:
        return {
            **self.thresholds,
            "discord_webhook_url": self.discord_webhook_url,
            "discord_webhook_configured": bool(self.discord_webhook_url),
        }

    def _can_fire(self, key: str, now: float) -> bool:
        last = self._last_fired.get(key, 0.0)
        return (now - last) >= ALERT_COOLDOWN_SECONDS

    def evaluate_alerts(self, snapshot: Dict[str, Any]) -> tuple[List[str], List[Dict[str, Any]]]:
        """Return (active_alert_metrics, newly_persisted_alerts)."""
        now = snapshot["ts"]
        active_metrics: List[str] = []
        new_alerts: List[Dict[str, Any]] = []

        # CPU threshold check
        cpu = snapshot["cpu"]
        if cpu >= self.thresholds["cpu_max"]:
            active_metrics.append("cpu")
            if self._can_fire("cpu", now):
                self._last_fired["cpu"] = now
                severity = "critical" if cpu >= min(95.0, self.thresholds["cpu_max"] + 10.0) else "warning"
                alert = save_alert(
                    severity=severity,
                    metric="CPU",
                    message=f"Uso de CPU elevado: {cpu:.1f}% (limite {self.thresholds['cpu_max']:.0f}%)",
                    ts=now,
                )
                new_alerts.append(alert)

        # RAM threshold check
        ram = snapshot["ram"]
        if ram >= self.thresholds["ram_max"]:
            active_metrics.append("ram")
            if self._can_fire("ram", now):
                self._last_fired["ram"] = now
                severity = "critical" if ram >= min(95.0, self.thresholds["ram_max"] + 10.0) else "warning"
                alert = save_alert(
                    severity=severity,
                    metric="RAM",
                    message=f"Uso de Memória RAM elevado: {ram:.1f}% (limite {self.thresholds['ram_max']:.0f}%)",
                    ts=now,
                )
                new_alerts.append(alert)

        # Disk high usage indicator (above 90%)
        disk_pct = snapshot.get("disk_percent", 0.0)
        if disk_pct >= 90.0:
            active_metrics.append("disk")
            if self._can_fire("disk", now):
                self._last_fired["disk"] = now
                alert = save_alert(
                    severity="warning",
                    metric="DISCO",
                    message=f"Espaço em disco crítico: {disk_pct:.1f}% utilizado",
                    ts=now,
                )
                new_alerts.append(alert)

        # Ping threshold / packet loss check
        ping_cf = snapshot.get("ping_cf")
        ping_google = snapshot.get("ping_google")
        ping_max = self.thresholds["ping_max"]

        ping_breached = False
        ping_reasons: List[str] = []
        if ping_cf is None:
            ping_breached = True
            ping_reasons.append("1.1.1.1 sem resposta (timeout)")
        elif ping_cf >= ping_max:
            ping_breached = True
            ping_reasons.append(f"1.1.1.1 em {ping_cf:.1f}ms")

        if ping_google is None:
            ping_breached = True
            ping_reasons.append("8.8.8.8 sem resposta (timeout)")
        elif ping_google >= ping_max:
            ping_breached = True
            ping_reasons.append(f"8.8.8.8 em {ping_google:.1f}ms")

        if ping_breached:
            active_metrics.append("ping")
            if self._can_fire("ping", now):
                self._last_fired["ping"] = now
                severity = "critical" if (ping_cf is None and ping_google is None) else "warning"
                alert = save_alert(
                    severity=severity,
                    metric="PING",
                    message=f"Alerta ICMP ({'; '.join(ping_reasons)} | limite {ping_max:.0f}ms)",
                    ts=now,
                )
                new_alerts.append(alert)

        return active_metrics, new_alerts


manager = ConnectionManager()
alert_engine = AlertEngine()
collector = SystemCollector()
latest_snapshot: Optional[Dict[str, Any]] = None
HOST_NAME = get_system_info().get("hostname", "unknown-host")


async def telemetry_loop() -> None:
    """Single background loop collecting, persisting, evaluating, and broadcasting every 1s."""
    global latest_snapshot
    tick_count = 0

    while True:
        loop_start = time.monotonic()
        try:
            snapshot = await collector.collect()
            save_metric(snapshot)
            active_alerts, new_alerts = alert_engine.evaluate_alerts(snapshot)

            if new_alerts and alert_engine.discord_webhook_url:
                for event in new_alerts:
                    asyncio.create_task(
                        send_discord_alert(
                            alert_engine.discord_webhook_url,
                            event,
                            HOST_NAME,
                        )
                    )

            payload = {
                **snapshot,
                "active_alerts": active_alerts,
                "new_alerts": new_alerts,
                "thresholds": dict(alert_engine.thresholds),
            }
            latest_snapshot = payload
            await manager.broadcast(payload)

            tick_count += 1
            if tick_count % 300 == 0:
                cleanup_old_metrics(hours=24)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            print(f"[Mini-Grafana] Telemetry loop error: {exc!r}")

        elapsed = time.monotonic() - loop_start
        await asyncio.sleep(max(0.05, 1.0 - elapsed))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    cleanup_old_metrics(hours=24)
    task = asyncio.create_task(telemetry_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Mini-Grafana Pro", version="3.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:4200",
        "http://127.0.0.1:4200",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if STATIC_DIR.is_dir():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _resolve_index_html() -> Path:
    angular_index = ANGULAR_DIST_DIR / "index.html"
    if angular_index.is_file():
        return angular_index
    return STATIC_DIR / "index.html"


@app.get("/", include_in_schema=False)
async def serve_dashboard() -> FileResponse:
    index_path = _resolve_index_html()
    if not index_path.is_file():
        raise HTTPException(
            status_code=503,
            detail="Frontend build not found. Run 'npm run build' in frontend/.",
        )
    return FileResponse(str(index_path))


@app.get("/api/sysinfo")
async def api_sysinfo() -> Dict[str, Any]:
    return {
        **get_system_info(),
        "thresholds": alert_engine.get_public_config(),
    }


@app.get("/api/history")
async def api_history(minutes: int = Query(default=15, ge=1, le=1440)) -> Dict[str, Any]:
    records = get_history(minutes=minutes)
    return {
        "minutes": minutes,
        "count": len(records),
        "data": records,
    }


@app.get("/api/alerts")
async def api_alerts() -> Dict[str, Any]:
    alerts = get_alerts(limit=30)
    return {"alerts": alerts}


@app.post("/api/thresholds")
async def api_update_thresholds(payload: ThresholdConfig) -> Dict[str, Any]:
    updated = alert_engine.update_thresholds(payload)
    return {"status": "ok", "thresholds": updated}


@app.post("/api/webhook/test")
async def api_test_webhook(payload: Optional[WebhookTestRequest] = None) -> JSONResponse:
    target_url = ""
    if payload is not None and payload.discord_webhook_url is not None:
        target_url = payload.discord_webhook_url.strip()
    if not target_url:
        target_url = alert_engine.discord_webhook_url

    ok, detail = await send_discord_test(target_url, HOST_NAME)
    if ok:
        return JSONResponse(status_code=200, content={"status": "ok", "message": detail})
    return JSONResponse(status_code=400, content={"status": "error", "detail": detail})


@app.get("/api/export")
async def api_export(minutes: int = Query(default=60, ge=1, le=1440)) -> StreamingResponse:
    records = get_history(minutes=minutes)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "timestamp_iso",
            "timestamp_unix",
            "cpu_pct",
            "ram_pct",
            "net_rx_kbs",
            "net_tx_kbs",
            "disk_read_mbs",
            "disk_write_mbs",
            "ping_cf_ms",
            "ping_google_ms",
        ]
    )
    for row in records:
        iso_ts = datetime.fromtimestamp(row["ts"]).isoformat(timespec="seconds")
        writer.writerow(
            [
                iso_ts,
                round(row["ts"], 2),
                row["cpu"],
                row["ram"],
                row["net_rx"],
                row["net_tx"],
                row["disk_read"],
                row["disk_write"],
                "" if row["ping_cf"] is None else row["ping_cf"],
                "" if row["ping_google"] is None else row["ping_google"],
            ]
        )

    output.seek(0)
    filename = f"mini_grafana_metrics_{minutes}m.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.websocket("/ws/metrics")
async def websocket_metrics(websocket: WebSocket) -> None:
    await manager.connect(websocket)
    try:
        if latest_snapshot is not None:
            await websocket.send_json(latest_snapshot)
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_angular_assets(full_path: str) -> FileResponse:
    if full_path.startswith("api/") or full_path.startswith("ws/"):
        raise HTTPException(status_code=404, detail="Not found")

    if ANGULAR_DIST_DIR.is_dir():
        dist_root = ANGULAR_DIST_DIR.resolve()
        candidate = (dist_root / full_path).resolve()
        if str(candidate).startswith(str(dist_root)) and candidate.is_file():
            return FileResponse(str(candidate))
        angular_index = dist_root / "index.html"
        if angular_index.is_file():
            return FileResponse(str(angular_index))

    fallback = STATIC_DIR / "index.html"
    if fallback.is_file():
        return FileResponse(str(fallback))
    raise HTTPException(status_code=404, detail="Not found")
