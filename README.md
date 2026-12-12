<div align="center">

# 📊 Mini-Grafana Pro

**Plataforma leve e profissional de observabilidade em tempo real com Angular (Standalone + Signals), FastAPI, WebSockets, SQLite WAL e Docker Multi-Stage.**

[![Angular](https://img.shields.io/badge/Angular-Standalone%20%2B%20Signals-DD0031?style=for-the-badge&logo=angular&logoColor=white)](https://angular.dev/)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![WebSockets](https://img.shields.io/badge/WebSockets-Live%201s-FF9830?style=for-the-badge&logo=socket.io&logoColor=white)](https://websockets.readthedocs.io/)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/wal.html)
[![Chart.js](https://img.shields.io/badge/Chart.js-4.4-FF6384?style=for-the-badge&logo=chartdotjs&logoColor=white)](https://www.chartjs.org/)
[![Docker](https://img.shields.io/badge/Docker-Multi--Stage-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

</div>

---

## 🖼️ Preview do Dashboard

### Visão Geral — KPIs & Gráficos em Tempo Real

![Mini-Grafana Pro — Visão Geral](docs/dashboard.png)

### Telemetria NOC — Núcleos, Interfaces, Conexões & Alertas

![Mini-Grafana Pro — Detalhes NOC](docs/dashboard2.png)

---

## ✨ Principais Funcionalidades

- ⚡ **Telemetria NOC em Tempo Real (1s):** CPU total, carga por núcleo/thread, MHz, RAM, Swap, Disco (espaço + I/O MB/s), Rede (RX/TX KB/s, acumulado na sessão, erros/drops), **Interfaces de Rede ativas**, **Portas & Conexões TCP (`ESTABLISHED`/`LISTEN`/`TIME_WAIT`)**, uptime e Top 8 processos.
- 🖥️ **Wallboard 100% Tela Cheia + Terminal TUI:** layout Angular sem margens laterais (`width: 100%`) com botão **⛶ Tela Cheia** (Fullscreen API) e um **Dashboard TUI em Rich (`tui/monitor.py`)** conectado ao mesmo WebSocket.
- 📡 **Broadcast WebSocket Escalável:** um único loop de coleta em background (via `lifespan` do FastAPI) distribui os snapshots para múltiplos clientes conectados simultaneamente sem duplicar carga no servidor, com reconexão automática a cada 2 segundos.
- 🗄️ **Persistência SQLite em Modo WAL:** armazenamento de séries temporais e alertas em `telemetry.db` com índice em timestamp (`idx_metrics_ts`), janelas de histórico (`1m`, `5m`, `15m`, `1h`) que sobrevivem ao `F5`, e limpeza automática de registros com mais de 24 horas.
- 🌐 **Sonda de Latência ICMP Paralela + Jitter & Perda:** monitoramento assíncrono simultâneo para `1.1.1.1` (Cloudflare) e `8.8.8.8` (Google) com cálculo de **Jitter (ms)** e **Perda de Pacote (%)** em janela móvel de 60 segundos.
- 🚨 **Motor de Alertas Configurável + Discord:** limites ajustáveis em runtime (`CPU`, `RAM`, `Ping`) com cooldown de 15 segundos por métrica para evitar flood no banco, destaque visual nos KPI cards, log persistido em tempo real e envio de **Embeds via Webhook do Discord**.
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
    D --> I["Discord Webhook (Embeds)"]
    B --> E["ConnectionManager (Broadcast)"]
    E --> F["WebSocket /ws/metrics"]
    C --> G["REST API (/api/history, /api/alerts, /api/export)"]
    F --> H["Angular Dashboard (Signals + Chart.js)"]
    F --> J["Terminal TUI (Rich)"]
    G --> H
```

---

## 🔌 Endpoints REST & WebSocket

| Método / Protocolo | Endpoint | Descrição |
| :--- | :--- | :--- |
| `GET` | `/` | Serve o build de produção do frontend Angular (`frontend/dist/frontend/browser`) |
| `GET` | `/api/sysinfo` | Metadados do host (hostname, SO, arquitetura, núcleos, IP local, boot time) e limites de alerta atuais |
| `GET` | `/api/history?minutes=15` | Retorna o histórico de métricas armazenadas no SQLite para a janela solicitada (`1` a `1440` min) |
| `GET` | `/api/alerts` | Lista os últimos 30 alertas persistidos no SQLite |
| `POST` | `/api/thresholds` | Atualiza em runtime os limites de alerta (`cpu_max`, `ram_max`, `ping_max`, `discord_webhook_url`) |
| `POST` | `/api/webhook/test` | Envia um Embed de teste para o Webhook do Discord informado (ou salvo) e retorna o resultado |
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

# 3. Instale as dependências do backend
pip install -r requirements.txt

# 4. Instale e gere o build de produção do frontend Angular
cd frontend
npm install
npm run build
cd ..

# 5. Inicie o servidor (servindo API + Angular build)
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

# 3. Instale as dependências do backend
pip install -r requirements.txt

# 4. Instale e gere o build de produção do frontend Angular
cd frontend && npm install && npm run build && cd ..

# 5. Inicie o servidor
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### 💻 Modo Desenvolvimento (Frontend Angular com Hot Reload)

Com o backend FastAPI rodando na porta `8000`, inicie o dev server do Angular com proxy automático (`/api` e `/ws` configurados em `frontend/proxy.conf.json`):

```bash
cd frontend
npm start
```

Acesse **http://localhost:4200** (dev) ou **http://localhost:8000** (produção servida pelo FastAPI).

---

## 🐳 Executando com Docker

O projeto utiliza um **`Dockerfile` Multi-Stage** (`node:22-alpine` compila o frontend Angular → `python:3.12-slim` + `iputils-ping` executa o FastAPI) e `docker-compose.yml` com volume persistente para o SQLite (`./data:/app/data`) e capability `NET_RAW` para sondas ICMP sem precisar de modo privilegiado.

```bash
# 1. (Opcional) Copie o arquivo de exemplo e configure seu Webhook do Discord
cp .env.example .env

# 2. Suba o container em background
docker compose up -d --build

# 3. Acompanhe os logs (opcional)
docker compose logs -f mini-grafana
```

Acesse **http://localhost:8000** no navegador. Para parar o serviço, execute `docker compose down`.

---

## 🔔 Alertas no Discord (Webhook)

Você pode receber alertas ricos (Embeds com severidade `🔴 CRITICAL` ou `⚠️ WARNING`, métrica, host e timestamp) diretamente em um canal do Discord de duas formas:

1. **Pela Interface Web (em runtime):**
   - Clique em **⚙ Alertas** na barra superior do dashboard.
   - Cole a URL do seu Webhook no campo **Discord Webhook URL** (`https://discord.com/api/webhooks/...`).
   - Clique em **🔔 Testar Webhook** para validar a conexão imediatamente (um Embed de confirmação será enviado sem fechar o modal).
   - Clique em **Salvar Limites** para ativar os alertas.

2. **Via Variável de Ambiente (`.env`):**
   - Crie um arquivo `.env` a partir de `.env.example` e defina `DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...`.
   - Ao iniciar o servidor (localmente ou via Docker Compose), o webhook já ficará pré-carregado.

---

## 🖥️ Dashboard no Terminal (TUI)

Além do Dashboard Web (Angular), o **Mini-Grafana Pro** inclui um **Dashboard de Rede no Terminal (TUI)** construído com `rich` e conectado ao mesmo WebSocket `/ws/metrics` em tempo real — ideal para monitorar servidores via SSH ou rodar em paralelo com a interface web.

```bash
# Monitorar o servidor local (padrão: ws://localhost:8000/ws/metrics)
python tui/monitor.py

# Monitorar um servidor remoto
python tui/monitor.py --url ws://192.168.1.50:8000/ws/metrics
```

O TUI exibe em tela cheia (sem piscar):
- **Header:** Hostname, SO, IP, Uptime e status `● LIVE (1s)` / `✕ RECONECTANDO...` com reconexão automática.
- **Recursos:** Barras de progresso para CPU, RAM, Swap, Disco e mini-barras por núcleo/thread.
- **Rede & Sonda ICMP:** Sparklines ASCII (`▁▂▃▄▅▆▇█`) de RX/TX, Latência `1.1.1.1` / `8.8.8.8`, Jitter (ms), Perda de Pacote (%) e tabela de Interfaces ativas.
- **Rodapé:** Top Processos ao lado do Log de Alertas em tempo real (`🔴 CRITICAL` / `⚠️ WARNING`).

---

## 📁 Estrutura do Projeto

```text
Mini-Grafana-Caseiro-com-WebSockets/
├── backend/
│   ├── __init__.py          # Inicialização do pacote backend
│   ├── collector.py         # Coleta de hardware, interfaces, conexões TCP, processos e ICMP (Jitter/Perda)
│   ├── database.py          # Camada SQLite (WAL), histórico, alertas e retenção de 24h
│   ├── notifier.py          # Envio assíncrono de Embeds para Webhook do Discord via httpx
│   └── main.py              # FastAPI, lifespan, Broadcast WebSocket, AlertEngine e API REST
├── frontend/
│   ├── proxy.conf.json      # Proxy de desenvolvimento (/api e /ws -> localhost:8000)
│   └── src/app/
│       ├── core/
│       │   ├── models/      # Interfaces TypeScript estritas (telemetry.models.ts)
│       │   └── services/    # TelemetryService (Signals + WS) e ThemeService
│       └── components/      # Standalone Components (OnPush): topbar (Tela Cheia), kpi-grid (6 cards),
│                            # line-chart-panel, cores-chart-panel, network-interfaces-panel,
│                            # connections-panel, processes-panel, alerts-panel e alerts-modal
├── tui/
│   └── monitor.py           # Dashboard de Rede no Terminal (TUI) com Rich + WebSockets
├── docs/
│   ├── dashboard.png        # Screenshot da visão geral (KPIs e gráficos em tempo real)
│   └── dashboard2.png       # Screenshot dos detalhes NOC (núcleos, interfaces, conexões e alertas)
├── Dockerfile               # Multi-stage build (node:22-alpine -> python:3.12-slim + iputils-ping)
├── docker-compose.yml       # Orquestração com volume SQLite persistente e cap_add NET_RAW
├── .dockerignore            # Exclusões do contexto de build Docker
├── .env.example             # Modelo de variáveis de ambiente (DISCORD_WEBHOOK_URL e DB_PATH)
├── requirements.txt         # Dependências Python do projeto (inclui httpx e rich)
├── .gitignore               # Arquivos ignorados pelo Git (venv, __pycache__, telemetry.db*, .env)
└── README.md                # Documentação do projeto
```
