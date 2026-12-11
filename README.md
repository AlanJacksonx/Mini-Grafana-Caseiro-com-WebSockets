<div align="center">

# 📊 Mini-Grafana Pro

**Plataforma leve e profissional de observabilidade em tempo real com FastAPI, WebSockets, SQLite WAL e Chart.js.**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebSockets](https://img.shields.io/badge/WebSockets-Live%201s-FF9830?style=for-the-badge&logo=socket.io&logoColor=white)](https://websockets.readthedocs.io/)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/wal.html)
[![Chart.js](https://img.shields.io/badge/Chart.js-4.4-FF6384?style=for-the-badge&logo=chartdotjs&logoColor=white)](https://www.chartjs.org/)
[![Status](https://img.shields.io/badge/Status-Online%20%26%20Ready-73BF69?style=for-the-badge)](https://github.com/AlanJacksonx/Mini-Grafana-Caseiro-com-WebSockets)

</div>

---

## 🖼️ Preview do Dashboard

![Mini-Grafana Pro](docs/dashboard.png)

> 💡 *Salve a captura de tela do seu dashboard em `docs/dashboard.png` para exibi-la automaticamente aqui no GitHub.*

---

## ✨ Principais Funcionalidades

- ⚡ **Telemetria em Tempo Real (1s):** coleta contínua de CPU total, carga individual por núcleo/thread, frequência em MHz, Memória RAM, Swap, Disco (espaço + I/O leitura/escrita em MB/s), tráfego de rede (RX/TX em KB/s), uptime e Top 8 processos por CPU/RAM.
- 📡 **Broadcast WebSocket Escalável:** um único loop de coleta em background (via `lifespan` do FastAPI) distribui os snapshots para múltiplos clientes conectados simultaneamente sem duplicar carga no servidor, com reconexão automática a cada 2 segundos.
- 🗄️ **Persistência SQLite em Modo WAL:** armazenamento de séries temporais e alertas em `telemetry.db` com índice em timestamp (`idx_metrics_ts`), janelas de histórico (`1m`, `5m`, `15m`, `1h`) que sobrevivem ao `F5`, e limpeza automática de registros com mais de 24 horas.
- 🌐 **Sonda de Latência ICMP Paralela:** monitoramento assíncrono simultâneo para `1.1.1.1` (Cloudflare) e `8.8.8.8` (Google), compatível com Windows (PT-BR/EN sem abrir janela de console) e Linux, com detecção de timeout/perda de pacote.
- 🚨 **Motor de Alertas Configurável:** limites ajustáveis em runtime (`CPU`, `RAM`, `Ping`) com cooldown de 15 segundos por métrica para evitar flood no banco, destaque visual nos KPI cards e log persistido em tempo real.
- 📥 **Exportação em CSV:** download imediato das métricas históricas para análise externa em planilhas ou notebooks.
- ♿ **Acessibilidade (a11y) e Alto Contraste:** tipografia com `tabular-nums` (zero jitter numérico), contraste WCAG AA, alternância entre tema **Dark (Grafana)** e **Alto Contraste** (salvo no `localStorage`), indicadores não dependentes apenas de cor (`🔴 CRITICAL`, `⚠️ WARNING`, `● Live`, `✕ Offline`), navegação por teclado (`:focus-visible`, `Esc` no modal) e suporte a `prefers-reduced-motion`.

---

## 🏗️ Arquitetura

```mermaid
flowchart LR
    A["SystemCollector (psutil + ICMP)"] --> B["Telemetry Loop (1s / lifespan)"]
    B --> C["SQLite (WAL) - telemetry.db"]
    B --> D["AlertEngine (Cooldown 15s)"]
    D --> C
    B --> E["ConnectionManager (Broadcast)"]
    E --> F["WebSocket /ws/metrics"]
    C --> G["REST API (/api/history, /api/alerts, /api/export)"]
    F --> H["Dashboard (Chart.js + KPIs)"]
    G --> H
```

---

## 🔌 Endpoints REST & WebSocket

| Método / Protocolo | Endpoint | Descrição |
| :--- | :--- | :--- |
| `GET` | `/` | Serve o dashboard principal (`static/index.html`) |
| `GET` | `/api/sysinfo` | Metadados do host (hostname, SO, arquitetura, núcleos, IP local, boot time) e limites de alerta atuais |
| `GET` | `/api/history?minutes=15` | Retorna o histórico de métricas armazenadas no SQLite para a janela solicitada (`1` a `1440` min) |
| `GET` | `/api/alerts` | Lista os últimos 30 alertas persistidos no SQLite |
| `POST` | `/api/thresholds` | Atualiza em runtime os limites de alerta (`cpu_max`, `ram_max`, `ping_max`) |
| `GET` | `/api/export?minutes=60` | Faz download em formato `.csv` das métricas registradas na janela informada |
| `WS` | `/ws/metrics` | Stream JSON em tempo real a cada 1 segundo com métricas, núcleos, processos e alertas ativos |

---

## 🚀 Instalação e Execução

### 🪟 Windows (PowerShell)

```powershell
# 1. Clone o repositório
git clone https://github.com/AlanJacksonx/Mini-Grafana-Caseiro-com-WebSockets.git
cd Mini-Grafana-Caseiro-com-WebSockets

# 2. Crie e ative o ambiente virtual
python -m venv venv
.\venv\Scripts\Activate.ps1

# 3. Instale as dependências
pip install -r requirements.txt

# 4. Inicie o servidor
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### 🐧 Linux / macOS

```bash
# 1. Clone o repositório
git clone https://github.com/AlanJacksonx/Mini-Grafana-Caseiro-com-WebSockets.git
cd Mini-Grafana-Caseiro-com-WebSockets

# 2. Crie e ative o ambiente virtual
python3 -m venv venv
source venv/bin/activate

# 3. Instale as dependências
pip install -r requirements.txt

# 4. Inicie o servidor
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

Após iniciar o servidor, abra no navegador: **http://localhost:8000**

---

## 📁 Estrutura do Projeto

```text
Mini-Grafana-Caseiro-com-WebSockets/
├── backend/
│   ├── __init__.py          # Inicialização do pacote backend
│   ├── collector.py         # Coleta de hardware (psutil), processos e ping ICMP assíncrono
│   ├── database.py          # Camada SQLite (WAL), histórico, alertas e retenção de 24h
│   └── main.py              # FastAPI, lifespan, Broadcast WebSocket, AlertEngine e API REST
├── static/
│   ├── index.html           # Estrutura semântica e acessível do dashboard
│   ├── style.css            # Tema Dark (Grafana) + Alto Contraste, tabular-nums e responsividade
│   └── app.js               # Cliente WebSocket, Chart.js com crosshair, modal e tema persistido
├── docs/
│   └── .gitkeep             # Pasta para screenshots e documentação visual (docs/dashboard.png)
├── requirements.txt         # Dependências Python do projeto
├── .gitignore               # Arquivos ignorados pelo Git (venv, __pycache__, telemetry.db*, .env)
└── README.md                # Documentação do projeto
```
