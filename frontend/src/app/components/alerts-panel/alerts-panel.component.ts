import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AlertEvent } from '../../core/models/telemetry.models';

@Component({
  selector: 'app-alerts-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel bottom-panel">
      <div class="panel-header">
        <h2>Log de Alertas (SQLite)</h2>
        <span class="panel-subtitle tabular-num">
          {{ alerts().length }} evento{{ alerts().length === 1 ? '' : 's' }}
        </span>
      </div>
      <div
        class="alerts-list"
        id="alertsList"
        role="log"
        aria-live="assertive"
        aria-relevant="additions text"
        aria-label="Log de alertas de telemetria"
      >
        @if (alerts().length === 0) {
          <div class="empty-alerts">Nenhum alerta registrado.</div>
        } @else {
          @for (a of alerts(); track a.id + '-' + a.ts) {
            <div class="alert-item" [class.critical]="a.severity === 'critical'">
              <div class="alert-top">
                <span class="alert-metric">
                  {{ a.severity === 'critical' ? '🔴 CRITICAL' : '⚠️ WARNING' }} · {{ a.metric }}
                </span>
                <span class="alert-time tabular-num">{{ formatDateTime(a.ts) }}</span>
              </div>
              <div class="alert-msg">{{ a.message }}</div>
            </div>
          }
        }
      </div>
    </article>
  `,
  styles: `
    .alerts-list {
      flex: 1;
      max-height: 245px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding-right: 4px;
    }

    .alert-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 8px 10px;
      border-radius: 4px;
      background-color: var(--bg-panel-alt);
      border: 1px solid rgba(255, 152, 48, 0.25);
      border-left: 3px solid var(--accent-orange);
    }

    .alert-item.critical {
      border-color: rgba(255, 92, 108, 0.35);
      border-left-color: var(--accent-red);
      background-color: rgba(255, 92, 108, 0.1);
    }

    .alert-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      font-family: var(--font-mono);
    }

    .alert-metric {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 700;
      color: var(--accent-orange);
    }

    .alert-item.critical .alert-metric {
      color: var(--accent-red);
    }

    .alert-time {
      color: var(--text-muted);
      white-space: nowrap;
    }

    .alert-msg {
      font-size: 12.5px;
      color: var(--text-primary);
    }

    .empty-alerts {
      color: var(--text-muted);
      text-align: center;
      padding: 28px 12px;
      font-size: 12.5px;
    }
  `,
})
export class AlertsPanelComponent {
  readonly alerts = input<AlertEvent[]>([]);

  formatDateTime(tsSeconds: number): string {
    const d = new Date(tsSeconds * 1000);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }
}
