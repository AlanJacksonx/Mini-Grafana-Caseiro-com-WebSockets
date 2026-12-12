import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ProcessInfo } from '../../core/models/telemetry.models';

@Component({
  selector: 'app-processes-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel bottom-panel">
      <div class="panel-header">
        <h2>Top 8 Processos (CPU / RAM)</h2>
        <span class="panel-subtitle">Tempo real</span>
      </div>
      <div class="table-wrapper" tabindex="0" aria-label="Tabela dos 8 processos com maior consumo">
        <table class="proc-table">
          <thead>
            <tr>
              <th scope="col">PID</th>
              <th scope="col">Processo</th>
              <th scope="col" class="num">CPU %</th>
              <th scope="col" class="num">RAM %</th>
            </tr>
          </thead>
          <tbody>
            @if (processes().length === 0) {
              <tr>
                <td colspan="4" class="empty-cell">Aguardando telemetria...</td>
              </tr>
            } @else {
              @for (p of processes(); track p.pid) {
                <tr>
                  <td class="tabular-num">{{ p.pid }}</td>
                  <td class="proc-name" [title]="p.name">{{ p.name }}</td>
                  <td class="num tabular-num">
                    @if (p.cpu > 50) {
                      <span class="metric-badge badge-cpu-crit" title="Alto consumo de CPU">
                        {{ p.cpu.toFixed(1) }}%
                      </span>
                    } @else if (p.cpu > 20) {
                      <span class="metric-badge badge-cpu-warn" title="Consumo elevado de CPU">
                        {{ p.cpu.toFixed(1) }}%
                      </span>
                    } @else {
                      {{ p.cpu.toFixed(1) }}%
                    }
                  </td>
                  <td class="num tabular-num">
                    @if (p.ram > 10) {
                      <span class="metric-badge badge-ram-warn" title="Consumo elevado de RAM">
                        {{ p.ram.toFixed(1) }}%
                      </span>
                    } @else {
                      {{ p.ram.toFixed(1) }}%
                    }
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
    .table-wrapper {
      overflow-x: auto;
      flex: 1;
      border-radius: 4px;
    }

    .proc-table {
      width: 100%;
      min-width: 310px;
      border-collapse: collapse;
      font-size: 12px;
      font-family: var(--font-mono);
    }

    .proc-table th {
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

    .proc-table td {
      padding: 6px 8px;
      border-bottom: 1px solid rgba(46, 51, 61, 0.65);
      color: var(--text-primary);
    }

    .proc-table tbody tr:hover {
      background-color: rgba(255, 255, 255, 0.03);
    }

    .proc-table tr:last-child td {
      border-bottom: none;
    }

    .proc-table .num {
      text-align: right;
      white-space: nowrap;
    }

    .proc-name {
      max-width: 175px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .metric-badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 4px;
      font-weight: 700;
    }

    .badge-cpu-warn {
      background-color: rgba(255, 152, 48, 0.18);
      border: 1px solid rgba(255, 152, 48, 0.5);
      color: var(--accent-orange);
    }

    .badge-cpu-crit {
      background-color: rgba(255, 92, 108, 0.2);
      border: 1px solid rgba(255, 92, 108, 0.6);
      color: var(--accent-red);
    }

    .badge-ram-warn {
      background-color: rgba(197, 136, 230, 0.18);
      border: 1px solid rgba(197, 136, 230, 0.55);
      color: var(--accent-purple);
    }

    .empty-cell {
      text-align: center;
      color: var(--text-muted);
      padding: 24px 8px !important;
    }
  `,
})
export class ProcessesPanelComponent {
  readonly processes = input<ProcessInfo[]>([]);
}
