import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  ConnectionStatus,
  SysInfo,
  ThemeMode,
  TimeWindowMinutes,
} from '../../core/models/telemetry.models';

@Component({
  selector: 'app-topbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar" role="banner">
      <div class="topbar-left">
        <div class="brand">
          <span class="brand-logo" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M3 17L9 11L13 15L21 7"
                stroke="#ff9830"
                stroke-width="2.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <circle cx="21" cy="7" r="2.5" fill="#ff9830" />
            </svg>
          </span>
          <h1 class="brand-title">Mini-Grafana</h1>
          <span class="brand-badge">PRO</span>
        </div>

        <div class="host-meta" aria-label="Metadados do servidor">
          <span class="meta-item">Host: {{ sysInfo()?.hostname ?? '--' }}</span>
          <span class="meta-sep" aria-hidden="true">|</span>
          <span class="meta-item">
            SO:
            @if (sysInfo(); as info) {
              {{ info.os }} ({{ info.architecture }})
            } @else {
              --
            }
          </span>
          <span class="meta-sep" aria-hidden="true">|</span>
          <span class="meta-item tabular-num">
            Cores:
            @if (sysInfo(); as info) {
              {{ info.physical_cores }}F / {{ info.logical_cores }}L
            } @else {
              --
            }
          </span>
          <span class="meta-sep" aria-hidden="true">|</span>
          <span class="meta-item tabular-num">IP: {{ sysInfo()?.local_ip ?? '--' }}</span>
          <span class="meta-sep" aria-hidden="true">|</span>
          <span class="meta-item meta-uptime tabular-num">Uptime: {{ formattedUptime() }}</span>
        </div>
      </div>

      <div class="topbar-right">
        <div class="time-selector" role="group" aria-label="Janela de histórico">
          @for (win of windows; track win.minutes) {
            <button
              type="button"
              class="time-btn"
              [class.active]="windowMinutes() === win.minutes"
              [attr.aria-pressed]="windowMinutes() === win.minutes"
              (click)="windowChange.emit(win.minutes)"
            >
              {{ win.label }}
            </button>
          }
        </div>

        <button
          type="button"
          class="action-btn"
          id="btnFullscreen"
          title="Alternar modo tela cheia (NOC Wallboard)"
          [class.active-toggle]="isFullscreen()"
          [attr.aria-pressed]="isFullscreen()"
          (click)="toggleFullscreen()"
        >
          <span aria-hidden="true">⛶</span>
          <span>{{ isFullscreen() ? 'Sair Tela Cheia' : 'Tela Cheia' }}</span>
        </button>

        <button
          type="button"
          class="action-btn"
          id="btnTheme"
          title="Alternar entre Dark e Alto Contraste"
          [class.active-toggle]="theme() === 'high-contrast'"
          [attr.aria-pressed]="theme() === 'high-contrast'"
          (click)="themeToggle.emit()"
        >
          <span aria-hidden="true">◐</span>
          <span>{{ theme() === 'high-contrast' ? 'Dark (Grafana)' : 'Alto Contraste' }}</span>
        </button>

        <button
          type="button"
          class="action-btn"
          id="btnPause"
          title="Pausar ou retomar stream"
          [class.paused]="isPaused()"
          [attr.aria-pressed]="isPaused()"
          (click)="pauseToggle.emit()"
        >
          <span aria-hidden="true">{{ isPaused() ? '▶' : '⏸' }}</span>
          <span>{{ isPaused() ? 'Retomar' : 'Pausar' }}</span>
        </button>

        <button
          type="button"
          class="action-btn"
          id="btnAlertsConfig"
          title="Configurar limites de alerta"
          aria-haspopup="dialog"
          aria-controls="alertsModal"
          (click)="openAlerts.emit()"
        >
          <span aria-hidden="true">⚙</span>
          <span>Alertas</span>
        </button>

        <button
          type="button"
          class="action-btn"
          id="btnExport"
          title="Exportar histórico em CSV"
          (click)="exportCsv.emit()"
        >
          <span aria-hidden="true">⬇</span>
          <span>CSV</span>
        </button>

        <div
          class="ws-badge"
          id="wsBadge"
          [class.live]="connectionStatus() === 'live'"
          [class.reconnecting]="connectionStatus() === 'reconnecting'"
          [class.paused]="connectionStatus() === 'paused'"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span class="ws-symbol" aria-hidden="true">{{ statusSymbol() }}</span>
          <span>{{ statusText() }}</span>
        </div>
      </div>
    </header>
  `,
  styles: `
    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 14px;
      padding: 10px 16px;
      background-color: var(--bg-topbar);
      border-bottom: 1px solid var(--border-color);
    }

    .topbar-left {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px 16px;
      min-width: 0;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .brand-logo {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      background: rgba(255, 152, 48, 0.14);
      border: 1px solid rgba(255, 152, 48, 0.45);
    }

    .brand-title {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.25px;
      color: var(--text-primary);
      line-height: 1.2;
    }

    .brand-badge {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.7px;
      padding: 2px 6px;
      border-radius: 4px;
      background: linear-gradient(135deg, #ff9830, #ff5c6c);
      color: #0b0c10;
    }

    .host-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 8px;
      font-size: 12px;
      color: var(--text-secondary);
      font-family: var(--font-mono);
    }

    .meta-sep {
      color: var(--border-hover);
    }

    .meta-uptime {
      color: var(--accent-green);
      font-weight: 600;
    }

    .topbar-right {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .time-selector {
      display: inline-flex;
      background-color: var(--bg-panel);
      border: 1px solid var(--border-color);
      border-radius: var(--radius);
      overflow: hidden;
    }

    .time-btn {
      background: transparent;
      border: none;
      color: var(--text-secondary);
      padding: 6px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 0.15s, color 0.15s;
    }

    .time-btn:hover {
      background-color: var(--bg-panel-alt);
      color: var(--text-primary);
    }

    .time-btn.active {
      background-color: rgba(99, 156, 245, 0.24);
      color: var(--accent-blue);
    }

    :host-context(html[data-theme="high-contrast"]) .time-btn.active {
      background-color: #ffffff;
      color: #000000;
    }

    .ws-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: var(--radius);
      font-size: 12px;
      font-weight: 700;
      border: 1px solid var(--border-color);
      background-color: var(--bg-panel);
    }

    .ws-symbol {
      font-size: 11px;
      line-height: 1;
    }

    .ws-badge.live {
      border-color: rgba(121, 204, 111, 0.55);
      color: var(--accent-green);
    }

    .ws-badge.reconnecting {
      border-color: rgba(255, 92, 108, 0.65);
      color: var(--accent-red);
    }

    .ws-badge.paused {
      border-color: rgba(255, 152, 48, 0.6);
      color: var(--accent-orange);
    }

    @media (max-width: 860px) {
      .topbar {
        padding: 10px 12px;
      }
    }

    @media (max-width: 580px) {
      .host-meta {
        font-size: 11px;
      }
      .topbar-right {
        width: 100%;
        justify-content: flex-start;
      }
    }
  `,
})
export class TopbarComponent {
  readonly sysInfo = input<SysInfo | null>(null);
  readonly uptimeSeconds = input<number | null>(null);
  readonly windowMinutes = input<TimeWindowMinutes>(15);
  readonly isPaused = input<boolean>(false);
  readonly theme = input<ThemeMode>('dark');
  readonly connectionStatus = input<ConnectionStatus>('reconnecting');

  readonly windowChange = output<TimeWindowMinutes>();
  readonly pauseToggle = output<void>();
  readonly themeToggle = output<void>();
  readonly openAlerts = output<void>();
  readonly exportCsv = output<void>();

  readonly isFullscreen = signal<boolean>(false);

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen.set(Boolean(document.fullscreenElement));
  }

  toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        // Ignore browser fullscreen rejection
      });
    } else {
      document.exitFullscreen?.().catch(() => {
        // Ignore browser fullscreen rejection
      });
    }
  }

  readonly windows: ReadonlyArray<{ label: string; minutes: TimeWindowMinutes }> = [
    { label: '1m', minutes: 1 },
    { label: '5m', minutes: 5 },
    { label: '15m', minutes: 15 },
    { label: '1h', minutes: 60 },
  ];

  readonly formattedUptime = computed<string>(() => {
    const total = this.uptimeSeconds();
    if (total === null || total === undefined) return '--';
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return days > 0
      ? `${days}d ${pad(hours)}:${pad(mins)}:${pad(secs)}`
      : `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  });

  readonly statusSymbol = computed<string>(() => {
    switch (this.connectionStatus()) {
      case 'live':
        return '●';
      case 'paused':
        return '⏸';
      default:
        return '✕';
    }
  });

  readonly statusText = computed<string>(() => {
    switch (this.connectionStatus()) {
      case 'live':
        return 'Live (1s)';
      case 'paused':
        return 'Pausado';
      default:
        return 'Offline · Reconectando...';
    }
  });
}
