import asyncio
import psutil
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse

app = FastAPI()

@app.get("/")
async def get_dashboard():
    with open("index.html", "r", encoding="utf-8") as f:
        return HTMLResponse(f.read())

@app.websocket("/ws/metrics")
async def metrics_endpoint(websocket: WebSocket):
    await websocket.accept()
    last_net = psutil.net_io_counters()

    try:
        while True:
            await asyncio.sleep(1)

            # Métricas de CPU e RAM
            cpu = psutil.cpu_percent(interval=None)
            ram = psutil.virtual_memory()

            # Delta de rede (bytes/s -> KB/s)
            current_net = psutil.net_io_counters()
            rx_kbps = round((current_net.bytes_recv - last_net.bytes_recv) / 1024, 2)
            tx_kbps = round((current_net.bytes_sent - last_net.bytes_sent) / 1024, 2)
            last_net = current_net

            payload = {
                "cpu": cpu,
                "ram_percent": ram.percent,
                "ram_used_gb": round(ram.used / (1024 ** 3), 2),
                "ram_total_gb": round(ram.total / (1024 ** 3), 2),
                "net_rx": rx_kbps,
                "net_tx": tx_kbps,
            }

            await websocket.send_json(payload)
    except WebSocketDisconnect:
        print("Cliente desconectado.")