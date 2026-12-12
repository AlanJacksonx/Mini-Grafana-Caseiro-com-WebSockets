import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NetworkConnectionsSummary } from '../../core/models/telemetry.models';

@Component({
  selector: 'app-connections-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel noc-panel" id="panelConnections">
      <div class="panel-header">
        <h2>Portas &amp; Conexões TCP/IP</h2>
        <span class="panel-subtitle tabular-num">
          ESTAB: {{ summary()?.counts?.established ?? 0 }} ·
          LISTEN: {{ summary()?.counts?.listen ?? 0 }} ·
          TW: {{ summary()?.counts?.time_wait ?? 0 }}
        </span>
      </div>
      <div class="table-wrapper" tabindex="0" aria-label="Tabela de portas em escuta e conexões ativas">
        <table class="noc-table">
          <thead>
            <tr>
              <th scope="col">Estado</th>
              <th scope="col">Porta / Endereço</th>
              <th scope="col">Processo</th>
              <th scope="col" class="num">Conns</th>
            </tr>
          </thead>
          <tbody>
            @if ((summary()?.top?.length ?? 0) === 0) {
              <tr>
                <td colspan="4" class="empty-cell">Nenhuma conexão visível (verifique permissões).</td>
              </tr>
            } @else {
              @for (c of summary()!.top; track c.status + '-' + c.port + '-' + c.process) {
                <tr>
                  <td>
                    <span
                      class="state-badge"
                      [class.listen]="c.status === 'LISTEN'"
                      [class.estab]="c.status === 'ESTABLISHED'"
                    >
                      {{ c.status }}
                    </span>
                  </td>
                  <td class="tabular-num addr-col" [title]="c.local_addr">{{ c.local_addr }}</td>
                  <td class="proc-col" [title]="c.process">{{ c.process }}</td>
                  <td class="num tabular-num">
                    <span class="count-pill">{{ c.count }}</span>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </article>
  `,
  styles: `
    .noc-panel {
      display: flex;
      flex-direction: column;
      min-height: 245px;
    }

    .table-wrapper {
      overflow-x: auto;
      flex: 1;
      border-radius: 4px;
    }

    .noc-table {
      width: 100%;
      min-width: 340px;
      border-collapse: collapse;
      font-size: 12px;
      font-family: var(--font-mono);
    }

    .noc-table th {
      text-align: left;
      padding: 7px 8px;
      color: var(--text-muted);
      font-weight: 700;
      border-bottom: 1px solid var(--border-color);
      font-family: var(--font-sans);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    .noc-table td {
      padding: 6px 8px;
      border-bottom: 1px solid rgba(46, 51, 61, 0.65);
      color: var(--text-primary);
      white-space: nowrap;
    }

    .noc-table tbody tr:hover {
      background-color: rgba(255, 255, 255, 0.03);
    }

    .noc-table tr:last-child td {
      border-bottom: none;
    }

    .noc-table .num {
      text-align: right;
    }

    .addr-col {
      max-width: 155px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .proc-col {
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .state-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .state-badge.listen {
      color: var(--accent-blue);
      background-color: rgba(99, 156, 245, 0.16);
      border: 1px solid rgba(99, 156, 245, 0.45);
    }

    .state-badge.estab {
      color: var(--accent-teal);
      background-color: rgba(66, 212, 184, 0.15);
      border: 1px solid rgba(66, 212, 184, 0.45);
    }

    .count-pill {
      display: inline-block;
      min-width: 24px;
      text-align: center;
      padding: 1px 6px;
      border-radius: 999px;
      background-color: var(--bg-panel-alt);
      border: 1px solid var(--border-color);
      font-weight: 700;
    }

    .empty-cell {
      text-align: center;
      color: var(--text-muted);
      padding: 24px 8px !important;
    }
  `,
})
export class ConnectionsPanelComponent {
  readonly summary = input<NetworkConnectionsSummary | null>(null);
}
