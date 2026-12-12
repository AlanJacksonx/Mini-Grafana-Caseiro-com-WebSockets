import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NetworkInterfaceInfo } from '../../core/models/telemetry.models';

@Component({
  selector: 'app-network-interfaces-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel noc-panel" id="panelInterfaces">
      <div class="panel-header">
        <h2>Interfaces de Rede Ativas</h2>
        <span class="panel-subtitle tabular-num">{{ interfaces().length }} adaptadores</span>
      </div>
      <div class="table-wrapper" tabindex="0" aria-label="Tabela de interfaces de rede ativas">
        <table class="noc-table">
          <thead>
            <tr>
              <th scope="col">Interface</th>
              <th scope="col">IPv4</th>
              <th scope="col">Status</th>
              <th scope="col" class="num">Vel.</th>
              <th scope="col" class="num">RX KB/s</th>
              <th scope="col" class="num">TX KB/s</th>
              <th scope="col" class="num">Err / Drop</th>
            </tr>
          </thead>
          <tbody>
            @if (interfaces().length === 0) {
              <tr>
                <td colspan="7" class="empty-cell">Aguardando dados de interfaces...</td>
              </tr>
            } @else {
              @for (iface of interfaces(); track iface.name) {
                <tr>
                  <td class="iface-name" [title]="iface.name">{{ iface.name }}</td>
                  <td class="tabular-num">{{ iface.ipv4 }}</td>
                  <td>
                    <span class="status-pill" [class.up]="iface.is_up" [class.down]="!iface.is_up">
                      {{ iface.is_up ? '● UP' : '✕ DOWN' }}
                    </span>
                  </td>
                  <td class="num tabular-num">
                    {{ iface.speed_mbps > 0 ? iface.speed_mbps + ' Mbps' : '--' }}
                  </td>
                  <td class="num tabular-num rx-col">{{ iface.rx_kbps.toFixed(1) }}</td>
                  <td class="num tabular-num tx-col">{{ iface.tx_kbps.toFixed(1) }}</td>
                  <td
                    class="num tabular-num"
                    [class.err-warn]="iface.errin + iface.errout + iface.dropin + iface.dropout > 0"
                  >
                    {{ iface.errin + iface.errout }} / {{ iface.dropin + iface.dropout }}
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
      min-width: 520px;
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

    .iface-name {
      max-width: 170px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .status-pill {
      display: inline-block;
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .status-pill.up {
      color: var(--accent-green);
      background-color: rgba(121, 204, 111, 0.14);
      border: 1px solid rgba(121, 204, 111, 0.45);
    }

    .status-pill.down {
      color: var(--accent-red);
      background-color: rgba(255, 92, 108, 0.15);
      border: 1px solid rgba(255, 92, 108, 0.45);
    }

    .rx-col { color: var(--accent-green); }
    .tx-col { color: var(--accent-orange); }
    .err-warn { color: var(--accent-red); font-weight: 700; }

    .empty-cell {
      text-align: center;
      color: var(--text-muted);
      padding: 24px 8px !important;
    }
  `,
})
export class NetworkInterfacesPanelComponent {
  readonly interfaces = input<NetworkInterfaceInfo[]>([]);
}
