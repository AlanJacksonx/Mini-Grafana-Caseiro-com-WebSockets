import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MetricSnapshot, ThresholdConfig } from '../../core/models/telemetry.models';

@Component({
  selector: 'app-kpi-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="kpi-grid" aria-label="Indicadores principais de sistema e rede">
      <!-- 1. CPU -->
      <article class="panel kpi-card" id="cardCpu" [class.card-alert]="isAlert('cpu')">
        <div class="kpi-header">
          <span class="kpi-title">
            CPU Total
            <span class="kpi-alert-pill" aria-hidden="true">⚠️ ALERTA</span>
          </span>
          <span class="kpi-tag tabular-num">
            @if (metric()?.cpu_freq_mhz; as freq) {
              {{ round(freq) }} MHz
            } @else {
              -- MHz
            }
          </span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value tabular-num">
            {{ metric() ? metric()!.cpu.toFixed(1) + '%' : '--%' }}
          </span>
          <span class="kpi-sub tabular-num">Limite: {{ thresholds().cpu_max }}%</span>
        </div>
        <div
          class="progress-track"
          role="progressbar"
          aria-label="Uso de CPU"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-valuenow]="cpuPct()"
        >
          <div
            class="progress-bar"
            [class.bar-red]="(metric()?.cpu ?? 0) >= thresholds().cpu_max"
            [class.bar-blue]="(metric()?.cpu ?? 0) < thresholds().cpu_max"
            [style.width.%]="cpuPct()"
          ></div>
        </div>
      </article>

      <!-- 2. RAM -->
      <article class="panel kpi-card" id="cardRam" [class.card-alert]="isAlert('ram')">
        <div class="kpi-header">
          <span class="kpi-title">
            Memória RAM
            <span class="kpi-alert-pill" aria-hidden="true">⚠️ ALERTA</span>
          </span>
          <span class="kpi-tag tabular-num">
            Swap: {{ metric() ? metric()!.swap.toFixed(1) + '%' : '--%' }}
          </span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value tabular-num">
            {{ metric() ? metric()!.ram.toFixed(1) + '%' : '--%' }}
          </span>
          <span class="kpi-sub tabular-num">
            @if (metric(); as m) {
              {{ m.ram_used_gb.toFixed(1) }} / {{ m.ram_total_gb.toFixed(1) }} GB
            } @else {
              -- / -- GB
            }
          </span>
        </div>
        <div
          class="progress-track"
          role="progressbar"
          aria-label="Uso de Memória RAM"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-valuenow]="ramPct()"
        >
          <div
            class="progress-bar"
            [class.bar-red]="(metric()?.ram ?? 0) >= thresholds().ram_max"
            [class.bar-purple]="(metric()?.ram ?? 0) < thresholds().ram_max"
            [style.width.%]="ramPct()"
          ></div>
        </div>
      </article>

      <!-- 3. DISK -->
      <article class="panel kpi-card" id="cardDisk" [class.card-alert]="isAlert('disk')">
        <div class="kpi-header">
          <span class="kpi-title">
            Disco Principal
            <span class="kpi-alert-pill" aria-hidden="true">⚠️ ALERTA</span>
          </span>
          <span class="kpi-tag tabular-num">
            @if (metric(); as m) {
              R: {{ m.disk_read.toFixed(1) }} | W: {{ m.disk_write.toFixed(1) }} MB/s
            } @else {
              R: 0.0 | W: 0.0 MB/s
            }
          </span>
        </div>
        <div class="kpi-value-row">
          <span class="kpi-value tabular-num">
            {{ metric() ? metric()!.disk_percent.toFixed(1) + '%' : '--%' }}
          </span>
          <span class="kpi-sub tabular-num">
            @if (metric(); as m) {
              {{ m.disk_used_gb.toFixed(0) }} / {{ m.disk_total_gb.toFixed(0) }} GB
            } @else {
              -- / -- GB
            }
          </span>
        </div>
        <div
          class="progress-track"
          role="progressbar"
          aria-label="Uso de Disco Principal"
          aria-valuemin="0"
          aria-valuemax="100"
          [attr.aria-valuenow]="diskPct()"
        >
          <div
            class="progress-bar"
            [class.bar-red]="(metric()?.disk_percent ?? 0) >= 90"
            [class.bar-amber]="(metric()?.disk_percent ?? 0) < 90"
            [style.width.%]="diskPct()"
          ></div>
        </div>
      </article>

      <!-- 4. ICMP LATENCY -->
      <article class="panel kpi-card" id="cardPing" [class.card-alert]="isAlert('ping')">
        <div class="kpi-header">
          <span class="kpi-title">
            Latência ICMP
            <span class="kpi-alert-pill" aria-hidden="true">⚠️ ALERTA</span>
          </span>
          <span class="kpi-tag tabular-num">Limite: {{ thresholds().ping_max }} ms</span>
        </div>
        <div class="kpi-ping-row">
          <div class="ping-pill">
            <span class="ping-label tabular-num">1.1.1.1</span>
            <span class="ping-val tabular-num" [class.timeout]="isPingTimeout(metric()?.ping_cf)">
              {{ formatPing(metric()?.ping_cf) }}
            </span>
          </div>
          <div class="ping-pill">
            <span class="ping-label tabular-num">8.8.8.8</span>
            <span class="ping-val tabular-num" [class.timeout]="isPingTimeout(metric()?.ping_google)">
              {{ formatPing(metric()?.ping_google) }}
            </span>
          </div>
        </div>
        <div class="kpi-net-footer tabular-num">
          <span>CF Jitter: <strong>{{ (metric()?.ping_cf_jitter ?? 0).toFixed(1) }} ms</strong></span>
          <span>GG Jitter: <strong>{{ (metric()?.ping_google_jitter ?? 0).toFixed(1) }} ms</strong></span>
        </div>
      </article>

      <!-- 5. REDE & PACOTES -->
      <article class="panel kpi-card" id="cardNetwork">
        <div class="kpi-header">
          <span class="kpi-title">Rede &amp; Pacotes</span>
          <span
            class="kpi-tag tabular-num"
            [class.tag-warn]="(metric()?.net_errors_total ?? 0) + (metric()?.net_drops_total ?? 0) > 0"
          >
            Err/Drop: {{ metric()?.net_errors_total ?? 0 }} / {{ metric()?.net_drops_total ?? 0 }}
          </span>
        </div>
        <div class="kpi-ping-row">
          <div class="ping-pill">
            <span class="ping-label">↓ RX</span>
            <span class="ping-val net-rx-val tabular-num">
              {{ (metric()?.net_rx ?? 0).toFixed(1) }} KB/s
            </span>
          </div>
          <div class="ping-pill">
            <span class="ping-label">↑ TX</span>
            <span class="ping-val net-tx-val tabular-num">
              {{ (metric()?.net_tx ?? 0).toFixed(1) }} KB/s
            </span>
          </div>
        </div>
        <div class="kpi-net-footer tabular-num">
          <span class="net-rx">
            Sessão RX: <strong>{{ (metric()?.net_session_rx_mb ?? 0).toFixed(2) }} MB</strong>
          </span>
          <span class="net-tx">
            TX: <strong>{{ (metric()?.net_session_tx_mb ?? 0).toFixed(2) }} MB</strong>
          </span>
        </div>
      </article>

      <!-- 6. CONEXÕES & JITTER -->
      <article
        class="panel kpi-card"
        id="cardConnections"
        [class.card-alert]="(metric()?.ping_packet_loss_pct ?? 0) > 10"
      >
        <div class="kpi-header">
          <span class="kpi-title">
            Conexões &amp; Jitter
            <span class="kpi-alert-pill" aria-hidden="true">⚠️ PERDA</span>
          </span>
          <span class="kpi-tag tabular-num">
            Perda 60s: {{ (metric()?.ping_packet_loss_pct ?? 0).toFixed(1) }}%
          </span>
        </div>
        <div class="kpi-ping-row">
          <div class="ping-pill">
            <span class="ping-label">ESTAB</span>
            <span class="ping-val conn-estab tabular-num">
              {{ metric()?.network_connections?.counts?.established ?? 0 }}
            </span>
          </div>
          <div class="ping-pill">
            <span class="ping-label">LISTEN</span>
            <span class="ping-val conn-listen tabular-num">
              {{ metric()?.network_connections?.counts?.listen ?? 0 }}
            </span>
          </div>
        </div>
        <div class="kpi-net-footer tabular-num">
          <span>Jitter Médio: <strong>{{ (metric()?.ping_jitter_ms ?? 0).toFixed(2) }} ms</strong></span>
          <span>TIME_WAIT: <strong>{{ metric()?.network_connections?.counts?.time_wait ?? 0 }}</strong></span>
        </div>
      </article>
    </section>
  `,
  styles: `
    .kpi-card {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }

    .kpi-card.card-alert {
      border-color: var(--accent-red);
      box-shadow: 0 0 0 1px rgba(255, 92, 108, 0.55), 0 0 18px rgba(255, 92, 108, 0.28);
    }

    .kpi-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    .kpi-title {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .kpi-alert-pill {
      display: none;
      font-size: 9.5px;
      font-weight: 800;
      padding: 1px 5px;
      border-radius: 4px;
      background-color: rgba(255, 92, 108, 0.2);
      border: 1px solid var(--accent-red);
      color: var(--accent-red);
      letter-spacing: 0.4px;
    }

    .kpi-card.card-alert .kpi-alert-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .kpi-tag {
      font-size: 11px;
      font-family: var(--font-mono);
      color: var(--text-muted);
      background-color: var(--bg-panel-alt);
      padding: 2px 6px;
      border-radius: 4px;
      border: 1px solid rgba(255, 255, 255, 0.05);
    }

    .kpi-tag.tag-warn {
      color: var(--accent-orange);
      border-color: rgba(255, 152, 48, 0.45);
    }

    .kpi-value-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
    }

    .kpi-value {
      font-size: 25px;
      font-weight: 700;
      font-family: var(--font-mono);
      color: var(--text-primary);
      letter-spacing: -0.5px;
    }

    .kpi-sub {
      font-size: 11.5px;
      font-family: var(--font-mono);
      color: var(--text-secondary);
    }

    .progress-track {
      width: 100%;
      height: 7px;
      border-radius: 999px;
      background-color: var(--bg-track);
      overflow: hidden;
    }

    .progress-bar {
      height: 100%;
      border-radius: 999px;
      transition: width 0.25s ease, background-color 0.25s ease;
    }

    .bar-blue { background-color: var(--accent-blue); }
    .bar-purple { background-color: var(--accent-purple); }
    .bar-amber { background-color: var(--accent-orange); }
    .bar-red { background-color: var(--accent-red); }

    .kpi-ping-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .ping-pill {
      background-color: var(--bg-panel-alt);
      border: 1px solid var(--border-color);
      border-radius: 4px;
      padding: 5px 7px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .ping-label {
      font-size: 10.5px;
      font-family: var(--font-mono);
      color: var(--text-secondary);
    }

    .ping-val {
      font-size: 13px;
      font-weight: 700;
      font-family: var(--font-mono);
      color: var(--accent-cyan);
      white-space: nowrap;
    }

    .ping-val.timeout {
      color: var(--accent-red);
    }

    .net-rx-val { color: var(--accent-green); }
    .net-tx-val { color: var(--accent-orange); }
    .conn-estab { color: var(--accent-teal); }
    .conn-listen { color: var(--accent-blue); }

    .kpi-net-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 11px;
      font-family: var(--font-mono);
      color: var(--text-secondary);
      padding-top: 1px;
    }

    .net-rx strong { color: var(--accent-green); }
    .net-tx strong { color: var(--accent-orange); }

    @media (max-width: 1380px) {
      .kpi-value {
        font-size: 23px;
      }
    }
  `,
})
export class KpiGridComponent {
  readonly metric = input<MetricSnapshot | null>(null);
  readonly thresholds = input.required<ThresholdConfig>();
  readonly activeAlerts = input<string[]>([]);

  private readonly alertSet = computed(() => new Set(this.activeAlerts()));

  readonly cpuPct = computed(() => Math.round(Math.min(100, Math.max(0, this.metric()?.cpu ?? 0))));
  readonly ramPct = computed(() => Math.round(Math.min(100, Math.max(0, this.metric()?.ram ?? 0))));
  readonly diskPct = computed(() =>
    Math.round(Math.min(100, Math.max(0, this.metric()?.disk_percent ?? 0))),
  );

  isAlert(key: string): boolean {
    return this.alertSet().has(key);
  }

  round(val: number): number {
    return Math.round(val);
  }

  isPingTimeout(val: number | null | undefined): boolean {
    return this.metric() !== null && (val === null || val === undefined);
  }

  formatPing(val: number | null | undefined): string {
    if (this.metric() === null) return '-- ms';
    if (val === null || val === undefined) return '✕ Timeout';
    return `${val.toFixed(1)} ms`;
  }
}
