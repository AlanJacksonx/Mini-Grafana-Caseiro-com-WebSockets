from datetime import datetime, timezone
from typing import Any, Dict, Tuple

import httpx

COLOR_CRITICAL = 15878492  # #F2495C
COLOR_WARNING = 16440874   # #FAD22A / Amber
COLOR_TEST = 5739762       # #5794F2 / Grafana Blue


def is_valid_webhook_url(url: str) -> bool:
    """Basic validation for Discord/HTTP webhook URLs."""
    cleaned = (url or "").strip()
    return cleaned.startswith("https://") and len(cleaned) > 16


def _build_alert_embed(event: Dict[str, Any], hostname: str) -> Dict[str, Any]:
    severity = str(event.get("severity", "warning")).lower()
    metric = str(event.get("metric", "SYSTEM")).upper()
    message = str(event.get("message", "Alerta de telemetria disparado."))
    ts = float(event.get("ts") or datetime.now(timezone.utc).timestamp())
    iso_ts = datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()

    is_critical = severity == "critical"
    icon = "🔴" if is_critical else "⚠️"
    sev_label = "CRITICAL" if is_critical else "WARNING"
    color = COLOR_CRITICAL if is_critical else COLOR_WARNING

    return {
        "username": "Mini-Grafana Pro",
        "embeds": [
            {
                "title": f"{icon} {sev_label} · {metric}",
                "description": message,
                "color": color,
                "fields": [
                    {"name": "Host", "value": f"`{hostname}`", "inline": True},
                    {"name": "Métrica", "value": f"`{metric}`", "inline": True},
                    {"name": "Severidade", "value": f"`{sev_label}`", "inline": True},
                ],
                "footer": {"text": "Mini-Grafana Pro · Observabilidade em Tempo Real"},
                "timestamp": iso_ts,
            }
        ],
    }


def _build_test_embed(hostname: str) -> Dict[str, Any]:
    iso_ts = datetime.now(timezone.utc).isoformat()
    return {
        "username": "Mini-Grafana Pro",
        "embeds": [
            {
                "title": "✅ Mini-Grafana Pro conectado com sucesso!",
                "description": (
                    f"Notificações em tempo real via Webhook do Discord estão ativas para o host `{hostname}`."
                ),
                "color": COLOR_TEST,
                "fields": [
                    {"name": "Host", "value": f"`{hostname}`", "inline": True},
                    {"name": "Status", "value": "`Operacional`", "inline": True},
                ],
                "footer": {"text": "Mini-Grafana Pro · Teste de Integração"},
                "timestamp": iso_ts,
            }
        ],
    }


async def send_discord_alert(webhook_url: str, event: Dict[str, Any], hostname: str) -> bool:
    """Send an asynchronous Discord Embed alert without crashing the telemetry loop."""
    url = (webhook_url or "").strip()
    if not is_valid_webhook_url(url):
        return False

    payload = _build_alert_embed(event, hostname)
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(url, json=payload)
            if 200 <= resp.status_code < 300:
                return True
            print(f"[Mini-Grafana] Discord webhook returned HTTP {resp.status_code}")
            return False
    except Exception as exc:
        print(f"[Mini-Grafana] Discord webhook delivery failed: {type(exc).__name__}")
        return False


async def send_discord_test(webhook_url: str, hostname: str) -> Tuple[bool, str]:
    """Send a test embed to verify Discord webhook connectivity."""
    url = (webhook_url or "").strip()
    if not url:
        return False, "Informe uma URL de Webhook do Discord antes de testar."
    if not is_valid_webhook_url(url):
        return False, "URL inválida. Utilize uma URL HTTPS válida do Discord (https://discord.com/api/webhooks/...)."

    payload = _build_test_embed(hostname)
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(url, json=payload)
            if 200 <= resp.status_code < 300:
                return True, "Embed de teste enviado com sucesso para o Discord!"
            return False, f"O Discord retornou HTTP {resp.status_code}. Verifique se a URL do webhook está ativa."
    except httpx.TimeoutException:
        return False, "Tempo limite excedido (timeout de 5s) ao conectar ao Discord."
    except httpx.RequestError as exc:
        return False, f"Erro de rede ao enviar webhook: {type(exc).__name__}"
    except Exception as exc:
        return False, f"Erro inesperado ao testar webhook: {type(exc).__name__}"
