import os
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

_DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "telemetry.db"
DB_PATH = Path(os.getenv("DB_PATH", str(_DEFAULT_DB_PATH)))


def _get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize SQLite tables and indexes."""
    with _get_connection() as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS metrics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts REAL NOT NULL,
                cpu REAL NOT NULL,
                ram REAL NOT NULL,
                net_rx REAL NOT NULL,
                net_tx REAL NOT NULL,
                disk_read REAL NOT NULL,
                disk_write REAL NOT NULL,
                ping_cf REAL,
                ping_google REAL
            );
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_metrics_ts ON metrics (ts);")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts REAL NOT NULL,
                severity TEXT NOT NULL,
                metric TEXT NOT NULL,
                message TEXT NOT NULL
            );
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts (ts);")
        conn.commit()


def save_metric(data: Dict[str, Any]) -> None:
    """Persist a single telemetry snapshot into the metrics table."""
    with _get_connection() as conn:
        conn.execute(
            """
            INSERT INTO metrics (
                ts, cpu, ram, net_rx, net_tx,
                disk_read, disk_write, ping_cf, ping_google
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["ts"],
                data["cpu"],
                data["ram"],
                data["net_rx"],
                data["net_tx"],
                data["disk_read"],
                data["disk_write"],
                data.get("ping_cf"),
                data.get("ping_google"),
            ),
        )
        conn.commit()


def get_history(minutes: int = 15) -> List[Dict[str, Any]]:
    """Fetch telemetry history for the last `minutes` minutes."""
    minutes = max(1, min(int(minutes), 1440))
    cutoff = time.time() - (minutes * 60)
    with _get_connection() as conn:
        rows = conn.execute(
            """
            SELECT ts, cpu, ram, net_rx, net_tx,
                   disk_read, disk_write, ping_cf, ping_google
            FROM metrics
            WHERE ts >= ?
            ORDER BY ts ASC
            """,
            (cutoff,),
        ).fetchall()
    return [dict(row) for row in rows]


def save_alert(
    severity: str,
    metric: str,
    message: str,
    ts: Optional[float] = None,
) -> Dict[str, Any]:
    """Persist an alert event and return the stored record."""
    event_ts = ts if ts is not None else time.time()
    with _get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO alerts (ts, severity, metric, message)
            VALUES (?, ?, ?, ?)
            """,
            (event_ts, severity, metric, message),
        )
        conn.commit()
        alert_id = cursor.lastrowid
    return {
        "id": alert_id,
        "ts": event_ts,
        "severity": severity,
        "metric": metric,
        "message": message,
    }


def get_alerts(limit: int = 30) -> List[Dict[str, Any]]:
    """Fetch the most recent alert records."""
    limit = max(1, min(int(limit), 200))
    with _get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, ts, severity, metric, message
            FROM alerts
            ORDER BY ts DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def cleanup_old_metrics(hours: int = 24) -> int:
    """Delete metrics older than `hours` hours and return deleted row count."""
    cutoff = time.time() - (hours * 3600)
    with _get_connection() as conn:
        cursor = conn.execute("DELETE FROM metrics WHERE ts < ?", (cutoff,))
        conn.commit()
        return cursor.rowcount
