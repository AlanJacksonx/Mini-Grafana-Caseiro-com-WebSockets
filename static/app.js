(() => {
  "use strict";

  const THEME_STORAGE_KEY = "mini_grafana_theme";

  const state = {
    windowMinutes: 15,
    paused: false,
    theme: "dark",
    ws: null,
    reconnectTimer: null,
    thresholds: {
      cpu_max: 85,
      ram_max: 85,
      ping_max: 120,
      discord_webhook_url: "",
    },
    alerts: [],
  };

  // DOM Elements
  const el = {
    metaHost: document.getElementById("metaHost"),
    metaOs: document.getElementById("metaOs"),
    metaCores: document.getElementById("metaCores"),
    metaIp: document.getElementById("metaIp"),
    metaUptime: document.getElementById("metaUptime"),

    wsBadge: document.getElementById("wsBadge"),
    wsSymbol: document.getElementById("wsSymbol"),
    wsBadgeText: document.getElementById("wsBadgeText"),

    btnTheme: document.getElementById("btnTheme"),
    themeLabel: document.getElementById("themeLabel"),
    btnPause: document.getElementById("btnPause"),
    pauseIcon: document.getElementById("pauseIcon"),
    pauseLabel: document.getElementById("pauseLabel"),
    btnAlertsConfig: document.getElementById("btnAlertsConfig"),
    btnExport: document.getElementById("btnExport"),
    timeButtons: document.querySelectorAll(".time-btn"),

    cardCpu: document.getElementById("cardCpu"),
    cardRam: document.getElementById("cardRam"),
    cardDisk: document.getElementById("cardDisk"),
    cardPing: document.getElementById("cardPing"),

    kpiCpuValue: document.getElementById("kpiCpuValue"),
    kpiCpuFreq: document.getElementById("kpiCpuFreq"),
    kpiCpuThreshold: document.getElementById("kpiCpuThreshold"),
    barCpu: document.getElementById("barCpu"),
    trackCpu: document.getElementById("trackCpu"),

    kpiRamValue: document.getElementById("kpiRamValue"),
    kpiSwap: document.getElementById("kpiSwap"),
    kpiRamGb: document.getElementById("kpiRamGb"),
    barRam: document.getElementById("barRam"),
    trackRam: document.getElementById("trackRam"),

    kpiDiskValue: document.getElementById("kpiDiskValue"),
    kpiDiskIo: document.getElementById("kpiDiskIo"),
    kpiDiskGb: document.getElementById("kpiDiskGb"),
    barDisk: document.getElementById("barDisk"),
    trackDisk: document.getElementById("trackDisk"),

    kpiPingCf: document.getElementById("kpiPingCf"),
    kpiPingGoogle: document.getElementById("kpiPingGoogle"),
    kpiPingThreshold: document.getElementById("kpiPingThreshold"),
    kpiNetRx: document.getElementById("kpiNetRx"),
    kpiNetTx: document.getElementById("kpiNetTx"),

    procTableBody: document.getElementById("procTableBody"),
    alertsList: document.getElementById("alertsList"),
    alertCount: document.getElementById("alertCount"),

    alertsModal: document.getElementById("alertsModal"),
    btnCloseModal: document.getElementById("btnCloseModal"),
    btnCancelModal: document.getElementById("btnCancelModal"),
    thresholdsForm: document.getElementById("thresholdsForm"),
    inputCpuMax: document.getElementById("inputCpuMax"),
    inputRamMax: document.getElementById("inputRamMax"),
    inputPingMax: document.getElementById("inputPingMax"),
    inputDiscordWebhook: document.getElementById("inputDiscordWebhook"),
    btnTestWebhook: document.getElementById("btnTestWebhook"),
    webhookFeedback: document.getElementById("webhookFeedback"),
  };

  // Helpers
  function formatTime(tsSeconds) {
    const d = new Date(tsSeconds * 1000);
    return d.toLocaleTimeString("pt-BR", { hour12: false });
  }

  function formatDateTime(tsSeconds) {
    const d = new Date(tsSeconds * 1000);
    return d.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  }

  function formatUptime(totalSeconds) {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return days > 0
      ? `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}`
      : `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function maxDataPoints() {
    return Math.max(60, state.windowMinutes * 60);
  }

  function getChartColors() {
    const isHighContrast = state.theme === "high-contrast";
    return {
      grid: isHighContrast ? "rgba(255, 255, 255, 0.25)" : "rgba(46, 51, 61, 0.55)",
      ticks: isHighContrast ? "#ffffff" : "#98a2b3",
      crosshair: isHighContrast ? "rgba(255, 230, 0, 0.85)" : "rgba(188, 196, 208, 0.45)",
      tooltipBg: isHighContrast ? "#000000" : "#14161a",
      tooltipBorder: isHighContrast ? "#ffffff" : "#474f5e",
      tooltipTitle: "#ffffff",
      tooltipBody: isHighContrast ? "#ffffff" : "#dce1ea",
    };
  }

  // Vertical Hover Crosshair Plugin for Line Charts
  const verticalHoverLinePlugin = {
    id: "verticalHoverLine",
    afterDatasetsDraw(chart) {
      const { ctx, tooltip, chartArea } = chart;
      if (!tooltip || !tooltip._active || tooltip._active.length === 0) return;
      const x = tooltip._active[0].element.x;
      if (x < chartArea.left || x > chartArea.right) return;

      const colors = getChartColors();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = colors.crosshair;
      ctx.stroke();
      ctx.restore();
    },
  };

  // Chart.js base options
  const commonLineOptions = (yMax = undefined, unit = "") => {
    const colors = getChartColors();
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: {
        mode: "index",
        intersect: false,
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: true,
          backgroundColor: colors.tooltipBg,
          borderColor: colors.tooltipBorder,
          borderWidth: 1,
          titleColor: colors.tooltipTitle,
          bodyColor: colors.tooltipBody,
          padding: 9,
          displayColors: true,
          callbacks: {
            label: (ctx) => {
              const val = ctx.parsed.y;
              if (val === null || val === undefined) {
                return ` ${ctx.dataset.label}: ✕ timeout`;
              }
              return ` ${ctx.dataset.label}: ${val}${unit}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { color: colors.grid },
          ticks: {
            color: colors.ticks,
            maxTicksLimit: 7,
            maxRotation: 0,
            font: { size: 10.5 },
          },
        },
        y: {
          beginAtZero: true,
          suggestedMax: yMax,
          max: yMax === 100 ? 100 : undefined,
          grid: { color: colors.grid },
          ticks: {
            color: colors.ticks,
            font: { size: 10.5 },
            callback: (v) => `${v}${unit}`,
          },
        },
      },
      elements: {
        point: { radius: 0, hoverRadius: 4, hitRadius: 10 },
        line: { tension: 0.25, borderWidth: 2 },
      },
    };
  };

  // Initialize 4 Line Charts + 1 Per-Core Bar Chart
  const chartCpuRam = new Chart(document.getElementById("chartCpuRam"), {
    type: "line",
    plugins: [verticalHoverLinePlugin],
    data: {
      labels: [],
      datasets: [
        {
          label: "CPU",
          data: [],
          borderColor: "#639cf5",
          backgroundColor: "rgba(99, 156, 245, 0.14)",
          fill: true,
        },
        {
          label: "RAM",
          data: [],
          borderColor: "#c588e6",
          backgroundColor: "rgba(197, 136, 230, 0.12)",
          fill: true,
        },
      ],
    },
    options: commonLineOptions(100, "%"),
  });

  const chartNetwork = new Chart(document.getElementById("chartNetwork"), {
    type: "line",
    plugins: [verticalHoverLinePlugin],
    data: {
      labels: [],
      datasets: [
        {
          label: "RX",
          data: [],
          borderColor: "#79cc6f",
          backgroundColor: "rgba(121, 204, 111, 0.14)",
          fill: true,
        },
        {
          label: "TX",
          data: [],
          borderColor: "#ff9830",
          backgroundColor: "rgba(255, 152, 48, 0.12)",
          fill: true,
        },
      ],
    },
    options: commonLineOptions(undefined, " KB/s"),
  });

  const chartPing = new Chart(document.getElementById("chartPing"), {
    type: "line",
    plugins: [verticalHoverLinePlugin],
    data: {
      labels: [],
      datasets: [
        {
          label: "1.1.1.1 (CF)",
          data: [],
          borderColor: "#5fd0f0",
          backgroundColor: "rgba(95, 208, 240, 0.1)",
          spanGaps: false,
          fill: false,
        },
        {
          label: "8.8.8.8 (Google)",
          data: [],
          borderColor: "#fce344",
          backgroundColor: "rgba(252, 227, 68, 0.1)",
          spanGaps: false,
          fill: false,
        },
      ],
    },
    options: commonLineOptions(undefined, " ms"),
  });

  const chartDiskIo = new Chart(document.getElementById("chartDiskIo"), {
    type: "line",
    plugins: [verticalHoverLinePlugin],
    data: {
      labels: [],
      datasets: [
        {
          label: "Leitura",
          data: [],
          borderColor: "#42d4b8",
          backgroundColor: "rgba(66, 212, 184, 0.14)",
          fill: true,
        },
        {
          label: "Escrita",
          data: [],
          borderColor: "#ff5c6c",
          backgroundColor: "rgba(255, 92, 108, 0.12)",
          fill: true,
        },
      ],
    },
    options: commonLineOptions(undefined, " MB/s"),
  });

  const chartCores = new Chart(document.getElementById("chartCores"), {
    type: "bar",
    data: {
      labels: [],
      datasets: [
        {
          label: "Uso (%)",
          data: [],
          backgroundColor: [],
          borderRadius: 3,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#14161a",
          borderColor: "#474f5e",
          borderWidth: 1,
          callbacks: {
            label: (ctx) => ` Carga: ${ctx.parsed.y}%`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: "#bcc4d0", font: { size: 10.5 } },
        },
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: "rgba(46, 51, 61, 0.55)" },
          ticks: {
            color: "#98a2b3",
            font: { size: 10.5 },
            callback: (v) => `${v}%`,
          },
        },
      },
    },
  });

  const allCharts = [chartCpuRam, chartNetwork, chartPing, chartDiskIo, chartCores];

  function refreshChartThemes() {
    const colors = getChartColors();
    allCharts.forEach((chart) => {
      if (chart.options.scales.x) {
        if (chart.options.scales.x.grid && chart.options.scales.x.grid.display !== false) {
          chart.options.scales.x.grid.color = colors.grid;
        }
        chart.options.scales.x.ticks.color = colors.ticks;
      }
      if (chart.options.scales.y) {
        chart.options.scales.y.grid.color = colors.grid;
        chart.options.scales.y.ticks.color = colors.ticks;
      }
      if (chart.options.plugins && chart.options.plugins.tooltip) {
        chart.options.plugins.tooltip.backgroundColor = colors.tooltipBg;
        chart.options.plugins.tooltip.borderColor = colors.tooltipBorder;
        chart.options.plugins.tooltip.titleColor = colors.tooltipTitle;
        chart.options.plugins.tooltip.bodyColor = colors.tooltipBody;
      }
      chart.update("none");
    });
  }

  function applyTheme(themeName) {
    const normalized = themeName === "high-contrast" ? "high-contrast" : "dark";
    state.theme = normalized;
    document.documentElement.setAttribute("data-theme", normalized);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch (_) {
      // Ignore storage quota / privacy errors
    }

    const isHC = normalized === "high-contrast";
    el.btnTheme.classList.toggle("active-toggle", isHC);
    el.btnTheme.setAttribute("aria-pressed", String(isHC));
    el.themeLabel.textContent = isHC ? "Dark (Grafana)" : "Alto Contraste";
    refreshChartThemes();
  }

  function pushPoint(chart, label, values) {
    const limit = maxDataPoints();
    chart.data.labels.push(label);
    values.forEach((val, idx) => {
      chart.data.datasets[idx].data.push(val);
    });
    if (chart.data.labels.length > limit) {
      chart.data.labels.shift();
      chart.data.datasets.forEach((ds) => ds.data.shift());
    }
    chart.update("none");
  }

  function hydrateChartsFromHistory(records) {
    const labels = records.map((r) => formatTime(r.ts));

    chartCpuRam.data.labels = [...labels];
    chartCpuRam.data.datasets[0].data = records.map((r) => r.cpu);
    chartCpuRam.data.datasets[1].data = records.map((r) => r.ram);
    chartCpuRam.update("none");

    chartNetwork.data.labels = [...labels];
    chartNetwork.data.datasets[0].data = records.map((r) => r.net_rx);
    chartNetwork.data.datasets[1].data = records.map((r) => r.net_tx);
    chartNetwork.update("none");

    chartPing.data.labels = [...labels];
    chartPing.data.datasets[0].data = records.map((r) => r.ping_cf);
    chartPing.data.datasets[1].data = records.map((r) => r.ping_google);
    chartPing.update("none");

    chartDiskIo.data.labels = [...labels];
    chartDiskIo.data.datasets[0].data = records.map((r) => r.disk_read);
    chartDiskIo.data.datasets[1].data = records.map((r) => r.disk_write);
    chartDiskIo.update("none");
  }

  function updateCoreChart(cores) {
    if (!Array.isArray(cores) || cores.length === 0) return;
    chartCores.data.labels = cores.map((_, i) => `C${i}`);
    chartCores.data.datasets[0].data = cores;
    chartCores.data.datasets[0].backgroundColor = cores.map((val) => {
      if (val > 80) return "#ff5c6c";
      if (val > 50) return "#ff9830";
      return "#639cf5";
    });
    chartCores.update("none");
  }

  function updateProcessesTable(processes) {
    if (!Array.isArray(processes) || processes.length === 0) {
      el.procTableBody.innerHTML =
        '<tr><td colspan="4" class="empty-cell">Nenhum processo disponível.</td></tr>';
      return;
    }
    const rows = processes
      .map((p) => {
        const cpuFormatted = `${p.cpu.toFixed(1)}%`;
        const ramFormatted = `${p.ram.toFixed(1)}%`;

        let cpuCell = cpuFormatted;
        if (p.cpu > 50) {
          cpuCell = `<span class="metric-badge badge-cpu-crit" title="Alto consumo de CPU">${cpuFormatted}</span>`;
        } else if (p.cpu > 20) {
          cpuCell = `<span class="metric-badge badge-cpu-warn" title="Consumo elevado de CPU">${cpuFormatted}</span>`;
        }

        let ramCell = ramFormatted;
        if (p.ram > 10) {
          ramCell = `<span class="metric-badge badge-ram-warn" title="Consumo elevado de RAM">${ramFormatted}</span>`;
        }

        return `
          <tr>
            <td>${p.pid}</td>
            <td class="proc-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</td>
            <td class="num">${cpuCell}</td>
            <td class="num">${ramCell}</td>
          </tr>
        `;
      })
      .join("");
    el.procTableBody.innerHTML = rows;
  }

  function renderAlerts() {
    el.alertCount.textContent = `${state.alerts.length} evento${state.alerts.length === 1 ? "" : "s"}`;
    if (state.alerts.length === 0) {
      el.alertsList.innerHTML = '<div class="empty-alerts">Nenhum alerta registrado.</div>';
      return;
    }
    el.alertsList.innerHTML = state.alerts
      .slice(0, 30)
      .map((a) => {
        const isCritical = a.severity === "critical";
        const sevClass = isCritical ? "critical" : "warning";
        const sevBadge = isCritical ? "🔴 CRITICAL" : "⚠️ WARNING";
        return `
          <div class="alert-item ${sevClass}">
            <div class="alert-top">
              <span class="alert-metric">${sevBadge} · ${escapeHtml(a.metric)}</span>
              <span class="alert-time">${formatDateTime(a.ts)}</span>
            </div>
            <div class="alert-msg">${escapeHtml(a.message)}</div>
          </div>
        `;
      })
      .join("");
  }

  function updateThresholdLabels() {
    el.kpiCpuThreshold.textContent = `Limite: ${state.thresholds.cpu_max}%`;
    el.kpiPingThreshold.textContent = `Limite: ${state.thresholds.ping_max} ms`;
  }

  function applySnapshot(data) {
    if (data.thresholds) {
      state.thresholds = { ...state.thresholds, ...data.thresholds };
      updateThresholdLabels();
    }

    // Uptime
    if (typeof data.uptime === "number") {
      el.metaUptime.textContent = `Uptime: ${formatUptime(data.uptime)}`;
    }

    // KPIs
    const cpuVal = Math.min(100, Math.max(0, data.cpu));
    el.kpiCpuValue.textContent = `${data.cpu.toFixed(1)}%`;
    el.kpiCpuFreq.textContent = data.cpu_freq_mhz ? `${Math.round(data.cpu_freq_mhz)} MHz` : "-- MHz";
    el.barCpu.style.width = `${cpuVal}%`;
    el.barCpu.className = `progress-bar ${data.cpu >= state.thresholds.cpu_max ? "bar-red" : "bar-blue"}`;
    el.trackCpu.setAttribute("aria-valuenow", String(Math.round(cpuVal)));

    const ramVal = Math.min(100, Math.max(0, data.ram));
    el.kpiRamValue.textContent = `${data.ram.toFixed(1)}%`;
    el.kpiSwap.textContent = `Swap: ${data.swap.toFixed(1)}%`;
    el.kpiRamGb.textContent = `${data.ram_used_gb.toFixed(1)} / ${data.ram_total_gb.toFixed(1)} GB`;
    el.barRam.style.width = `${ramVal}%`;
    el.barRam.className = `progress-bar ${data.ram >= state.thresholds.ram_max ? "bar-red" : "bar-purple"}`;
    el.trackRam.setAttribute("aria-valuenow", String(Math.round(ramVal)));

    const diskVal = Math.min(100, Math.max(0, data.disk_percent));
    el.kpiDiskValue.textContent = `${data.disk_percent.toFixed(1)}%`;
    el.kpiDiskIo.textContent = `R: ${data.disk_read.toFixed(1)} | W: ${data.disk_write.toFixed(1)} MB/s`;
    el.kpiDiskGb.textContent = `${data.disk_used_gb.toFixed(0)} / ${data.disk_total_gb.toFixed(0)} GB`;
    el.barDisk.style.width = `${diskVal}%`;
    el.barDisk.className = `progress-bar ${data.disk_percent >= 90 ? "bar-red" : "bar-amber"}`;
    el.trackDisk.setAttribute("aria-valuenow", String(Math.round(diskVal)));

    if (data.ping_cf === null || data.ping_cf === undefined) {
      el.kpiPingCf.textContent = "✕ Timeout";
      el.kpiPingCf.classList.add("timeout");
    } else {
      el.kpiPingCf.textContent = `${data.ping_cf.toFixed(1)} ms`;
      el.kpiPingCf.classList.remove("timeout");
    }

    if (data.ping_google === null || data.ping_google === undefined) {
      el.kpiPingGoogle.textContent = "✕ Timeout";
      el.kpiPingGoogle.classList.add("timeout");
    } else {
      el.kpiPingGoogle.textContent = `${data.ping_google.toFixed(1)} ms`;
      el.kpiPingGoogle.classList.remove("timeout");
    }

    el.kpiNetRx.textContent = `${data.net_rx.toFixed(1)} KB/s`;
    el.kpiNetTx.textContent = `${data.net_tx.toFixed(1)} KB/s`;

    // Active alert card borders & non-color badges
    const active = new Set(data.active_alerts || []);
    el.cardCpu.classList.toggle("card-alert", active.has("cpu"));
    el.cardRam.classList.toggle("card-alert", active.has("ram"));
    el.cardDisk.classList.toggle("card-alert", active.has("disk"));
    el.cardPing.classList.toggle("card-alert", active.has("ping"));

    // Line Charts
    const label = formatTime(data.ts);
    pushPoint(chartCpuRam, label, [data.cpu, data.ram]);
    pushPoint(chartNetwork, label, [data.net_rx, data.net_tx]);
    pushPoint(chartPing, label, [data.ping_cf, data.ping_google]);
    pushPoint(chartDiskIo, label, [data.disk_read, data.disk_write]);

    // Bottom Panels
    updateCoreChart(data.cpu_per_core);
    updateProcessesTable(data.processes);

    if (Array.isArray(data.new_alerts) && data.new_alerts.length > 0) {
      state.alerts = [...data.new_alerts.reverse(), ...state.alerts].slice(0, 30);
      renderAlerts();
    }
  }

  // API Calls
  async function loadSysInfo() {
    try {
      const res = await fetch("/api/sysinfo");
      if (!res.ok) return;
      const info = await res.json();
      el.metaHost.textContent = `Host: ${info.hostname}`;
      el.metaOs.textContent = `SO: ${info.os} (${info.architecture})`;
      el.metaCores.textContent = `Cores: ${info.physical_cores}F / ${info.logical_cores}L`;
      el.metaIp.textContent = `IP: ${info.local_ip}`;
      if (info.thresholds) {
        state.thresholds = { ...info.thresholds };
        updateThresholdLabels();
      }
    } catch (err) {
      console.error("Failed to fetch sysinfo:", err);
    }
  }

  async function loadHistory(minutes) {
    try {
      const res = await fetch(`/api/history?minutes=${encodeURIComponent(minutes)}`);
      if (!res.ok) return;
      const payload = await res.json();
      hydrateChartsFromHistory(payload.data || []);
    } catch (err) {
      console.error("Failed to fetch history:", err);
    }
  }

  async function loadAlerts() {
    try {
      const res = await fetch("/api/alerts");
      if (!res.ok) return;
      const payload = await res.json();
      state.alerts = payload.alerts || [];
      renderAlerts();
    } catch (err) {
      console.error("Failed to fetch alerts:", err);
    }
  }

  // WebSocket Connection with 2s Auto-Reconnect
  function setWsBadge(mode, symbol, text) {
    el.wsBadge.className = `ws-badge ${mode}`;
    el.wsSymbol.textContent = symbol;
    el.wsBadgeText.textContent = text;
  }

  function connectWebSocket() {
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws/metrics`;

    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.onopen = () => {
      if (state.paused) {
        setWsBadge("paused", "⏸", "Pausado");
      } else {
        setWsBadge("live", "●", "Live (1s)");
      }
    };

    ws.onmessage = (event) => {
      if (state.paused) return;
      try {
        const data = JSON.parse(event.data);
        applySnapshot(data);
      } catch (err) {
        console.error("Invalid telemetry payload:", err);
      }
    };

    ws.onclose = () => {
      setWsBadge("reconnecting", "✕", "Offline · Reconectando...");
      state.reconnectTimer = setTimeout(connectWebSocket, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  // UI Event Bindings
  el.timeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mins = Number(btn.dataset.minutes);
      if (!mins || mins === state.windowMinutes) return;
      state.windowMinutes = mins;
      el.timeButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-pressed", String(isActive));
      });
      loadHistory(mins);
    });
  });

  el.btnTheme.addEventListener("click", () => {
    applyTheme(state.theme === "high-contrast" ? "dark" : "high-contrast");
  });

  el.btnPause.addEventListener("click", () => {
    state.paused = !state.paused;
    el.btnPause.classList.toggle("paused", state.paused);
    el.btnPause.setAttribute("aria-pressed", String(state.paused));
    el.pauseIcon.textContent = state.paused ? "▶" : "⏸";
    el.pauseLabel.textContent = state.paused ? "Retomar" : "Pausar";

    if (state.paused) {
      setWsBadge("paused", "⏸", "Pausado");
    } else if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      setWsBadge("live", "●", "Live (1s)");
      loadHistory(state.windowMinutes);
    } else {
      setWsBadge("reconnecting", "✕", "Offline · Reconectando...");
    }
  });

  el.btnExport.addEventListener("click", () => {
    window.location.href = `/api/export?minutes=60`;
  });

  function setWebhookFeedback(kind, message) {
    el.webhookFeedback.className = `webhook-feedback ${kind}`;
    el.webhookFeedback.textContent = message;
  }

  function openAlertsModal() {
    el.inputCpuMax.value = state.thresholds.cpu_max;
    el.inputRamMax.value = state.thresholds.ram_max;
    el.inputPingMax.value = state.thresholds.discord_webhook_url !== undefined
      ? state.thresholds.ping_max
      : state.thresholds.ping_max;
    el.inputDiscordWebhook.value = state.thresholds.discord_webhook_url || "";
    setWebhookFeedback("", "");
    el.alertsModal.classList.remove("hidden");
    el.inputCpuMax.focus();
  }

  function closeAlertsModal() {
    if (el.alertsModal.classList.contains("hidden")) return;
    el.alertsModal.classList.add("hidden");
    el.btnAlertsConfig.focus();
  }

  el.btnAlertsConfig.addEventListener("click", openAlertsModal);
  el.btnCloseModal.addEventListener("click", closeAlertsModal);
  el.btnCancelModal.addEventListener("click", closeAlertsModal);
  el.alertsModal.addEventListener("click", (e) => {
    if (e.target === el.alertsModal) closeAlertsModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.alertsModal.classList.contains("hidden")) {
      e.preventDefault();
      closeAlertsModal();
    }
  });

  el.btnTestWebhook.addEventListener("click", async () => {
    const url = (el.inputDiscordWebhook.value || "").trim();
    el.btnTestWebhook.disabled = true;
    setWebhookFeedback("pending", "Enviando teste...");
    try {
      const res = await fetch("/api/webhook/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discord_webhook_url: url }),
      });
      const result = await res.json();
      if (res.ok && result.status === "ok") {
        setWebhookFeedback("ok", `✓ ${result.message || "Enviado com sucesso!"}`);
      } else {
        setWebhookFeedback("error", `✕ ${result.detail || "Falha ao enviar webhook."}`);
      }
    } catch (err) {
      setWebhookFeedback("error", "✕ Erro de conexão com o backend.");
    } finally {
      el.btnTestWebhook.disabled = false;
    }
  });

  el.thresholdsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      cpu_max: Number(el.inputCpuMax.value),
      ram_max: Number(el.inputRamMax.value),
      ping_max: Number(el.inputPingMax.value),
      discord_webhook_url: (el.inputDiscordWebhook.value || "").trim(),
    };
    try {
      const res = await fetch("/api/thresholds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const result = await res.json();
        if (result.thresholds) {
          state.thresholds = { ...state.thresholds, ...result.thresholds };
          updateThresholdLabels();
        }
        closeAlertsModal();
      }
    } catch (err) {
      console.error("Failed to update thresholds:", err);
    }
  });

  // Bootstrap
  async function init() {
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === "high-contrast" || savedTheme === "dark") {
        applyTheme(savedTheme);
      }
    } catch (_) {
      // Ignore storage access errors
    }

    await Promise.all([
      loadSysInfo(),
      loadHistory(state.windowMinutes),
      loadAlerts(),
    ]);
    connectWebSocket();
  }

  init();
})();
