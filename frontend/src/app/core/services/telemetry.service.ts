import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import {
  AlertEvent,
  AlertsResponse,
  ConnectionStatus,
  HistoryPoint,
  HistoryResponse,
  MetricSnapshot,
  SysInfo,
  ThresholdConfig,
  ThresholdUpdateResponse,
  TimeWindowMinutes,
  WebhookTestResponse,
} from '../models/telemetry.models';

@Injectable({ providedIn: 'root' })
export class TelemetryService implements OnDestroy {
  private readonly http = inject(HttpClient);

  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isDestroyed = false;

  // Core reactive signals
  readonly sysInfo = signal<SysInfo | null>(null);
  readonly latestMetric = signal<MetricSnapshot | null>(null);
  readonly history = signal<HistoryPoint[]>([]);
  readonly windowMinutes = signal<TimeWindowMinutes>(15);
  readonly isPaused = signal<boolean>(false);
  readonly wsConnected = signal<boolean>(false);
  readonly activeAlerts = signal<string[]>([]);
  readonly liveAlerts = signal<AlertEvent[]>([]);
  readonly thresholds = signal<ThresholdConfig>({
    cpu_max: 85,
    ram_max: 85,
    ping_max: 120,
    discord_webhook_url: '',
    discord_webhook_configured: false,
  });

  readonly connectionStatus = computed<ConnectionStatus>(() => {
    if (this.isPaused()) {
      return 'paused';
    }
    return this.wsConnected() ? 'live' : 'reconnecting';
  });

  readonly maxPoints = computed<number>(() => Math.max(60, this.windowMinutes() * 60));

  // REST API methods
  getSysInfo(): Observable<SysInfo> {
    return this.http.get<SysInfo>('/api/sysinfo');
  }

  getHistory(minutes: number): Observable<HistoryResponse> {
    return this.http.get<HistoryResponse>(`/api/history?minutes=${encodeURIComponent(minutes)}`);
  }

  getAlerts(): Observable<AlertsResponse> {
    return this.http.get<AlertsResponse>('/api/alerts');
  }

  saveThresholds(cfg: ThresholdConfig): Observable<ThresholdUpdateResponse> {
    return this.http.post<ThresholdUpdateResponse>('/api/thresholds', cfg);
  }

  testWebhook(url: string): Observable<WebhookTestResponse> {
    return this.http
      .post<WebhookTestResponse>('/api/webhook/test', { discord_webhook_url: url })
      .pipe(
        catchError((err) => {
          const detail =
            err?.error?.detail ||
            err?.error?.message ||
            'Erro de conexão ao testar webhook.';
          return of<WebhookTestResponse>({ status: 'error', detail });
        }),
      );
  }

  // Initialization & state orchestration
  init(): void {
    this.loadSysInfo();
    this.loadHistory(this.windowMinutes());
    this.loadAlerts();
    this.connectWebSocket();
  }

  loadSysInfo(): void {
    this.getSysInfo().subscribe({
      next: (info) => {
        this.sysInfo.set(info);
        if (info.thresholds) {
          this.thresholds.set({
            ...this.thresholds(),
            ...info.thresholds,
          });
        }
      },
      error: (err) => console.error('Failed to fetch sysinfo:', err),
    });
  }

  loadHistory(minutes: TimeWindowMinutes): void {
    this.windowMinutes.set(minutes);
    this.getHistory(minutes)
      .pipe(map((res) => res.data ?? []))
      .subscribe({
        next: (points) => this.history.set(points),
        error: (err) => console.error('Failed to fetch history:', err),
      });
  }

  loadAlerts(): void {
    this.getAlerts().subscribe({
      next: (res) => this.liveAlerts.set(res.alerts ?? []),
      error: (err) => console.error('Failed to fetch alerts:', err),
    });
  }

  togglePause(): void {
    const nextPaused = !this.isPaused();
    this.isPaused.set(nextPaused);
    if (!nextPaused && this.wsConnected()) {
      this.loadHistory(this.windowMinutes());
    }
  }

  updateThresholdsState(updated: ThresholdConfig): void {
    this.thresholds.set({
      ...this.thresholds(),
      ...updated,
    });
  }

  exportCsv(): void {
    window.location.href = '/api/export?minutes=60';
  }

  // WebSocket management with 2s auto-reconnect
  connectWebSocket(): void {
    if (this.isDestroyed) return;
    this.clearReconnectTimer();
    this.closeSocketOnly();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/metrics`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.isDestroyed) {
        ws.close();
        return;
      }
      this.wsConnected.set(true);
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      if (this.isPaused()) return;
      try {
        const snapshot = JSON.parse(event.data) as MetricSnapshot;
        this.handleSnapshot(snapshot);
      } catch (err) {
        console.error('Invalid telemetry payload:', err);
      }
    };

    ws.onclose = () => {
      this.wsConnected.set(false);
      if (!this.isDestroyed) {
        this.reconnectTimer = setTimeout(() => this.connectWebSocket(), 2000);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private handleSnapshot(snapshot: MetricSnapshot): void {
    this.latestMetric.set(snapshot);
    this.activeAlerts.set(snapshot.active_alerts ?? []);

    if (snapshot.thresholds) {
      this.thresholds.update((prev) => ({
        ...prev,
        ...snapshot.thresholds,
      }));
    }

    const point: HistoryPoint = {
      ts: snapshot.ts,
      cpu: snapshot.cpu,
      ram: snapshot.ram,
      net_rx: snapshot.net_rx,
      net_tx: snapshot.net_tx,
      disk_read: snapshot.disk_read,
      disk_write: snapshot.disk_write,
      ping_cf: snapshot.ping_cf,
      ping_google: snapshot.ping_google,
    };

    const limit = this.maxPoints();
    this.history.update((curr) => {
      const next = [...curr, point];
      return next.length > limit ? next.slice(next.length - limit) : next;
    });

    if (Array.isArray(snapshot.new_alerts) && snapshot.new_alerts.length > 0) {
      const incoming = [...snapshot.new_alerts].reverse();
      this.liveAlerts.update((curr) => [...incoming, ...curr].slice(0, 30));
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeSocketOnly(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.clearReconnectTimer();
    this.closeSocketOnly();
  }
}
