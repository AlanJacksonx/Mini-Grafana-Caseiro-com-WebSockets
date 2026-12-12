import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TelemetryService } from './core/services/telemetry.service';
import { ThemeService } from './core/services/theme.service';
import { ThresholdConfig, TimeWindowMinutes } from './core/models/telemetry.models';
import { TopbarComponent } from './components/topbar/topbar.component';
import { KpiGridComponent } from './components/kpi-grid/kpi-grid.component';
import {
  LineChartPanelComponent,
  LineSeriesConfig,
} from './components/line-chart-panel/line-chart-panel.component';
import { CoresChartPanelComponent } from './components/cores-chart-panel/cores-chart-panel.component';
import { ProcessesPanelComponent } from './components/processes-panel/processes-panel.component';
import { AlertsPanelComponent } from './components/alerts-panel/alerts-panel.component';
import { AlertsModalComponent } from './components/alerts-modal/alerts-modal.component';
import { NetworkInterfacesPanelComponent } from './components/network-interfaces-panel/network-interfaces-panel.component';
import { ConnectionsPanelComponent } from './components/connections-panel/connections-panel.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    TopbarComponent,
    KpiGridComponent,
    LineChartPanelComponent,
    CoresChartPanelComponent,
    ProcessesPanelComponent,
    AlertsPanelComponent,
    AlertsModalComponent,
    NetworkInterfacesPanelComponent,
    ConnectionsPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected readonly telemetry = inject(TelemetryService);
  protected readonly themeService = inject(ThemeService);

  protected readonly modalOpen = signal<boolean>(false);

  protected readonly timeLabels = computed<string[]>(() =>
    this.telemetry.history().map((p) => {
      const d = new Date(p.ts * 1000);
      return d.toLocaleTimeString('pt-BR', { hour12: false });
    }),
  );

  protected readonly cpuRamSeries = computed<LineSeriesConfig[]>(() => {
    const pts = this.telemetry.history();
    return [
      {
        label: 'CPU',
        color: '#639cf5',
        bgColor: 'rgba(99, 156, 245, 0.14)',
        dotClass: 'dot-blue',
        fill: true,
        data: pts.map((p) => p.cpu),
      },
      {
        label: 'RAM',
        color: '#c588e6',
        bgColor: 'rgba(197, 136, 230, 0.12)',
        dotClass: 'dot-purple',
        fill: true,
        data: pts.map((p) => p.ram),
      },
    ];
  });

  protected readonly networkSeries = computed<LineSeriesConfig[]>(() => {
    const pts = this.telemetry.history();
    return [
      {
        label: 'RX (Download)',
        color: '#79cc6f',
        bgColor: 'rgba(121, 204, 111, 0.14)',
        dotClass: 'dot-green',
        fill: true,
        data: pts.map((p) => p.net_rx),
      },
      {
        label: 'TX (Upload)',
        color: '#ff9830',
        bgColor: 'rgba(255, 152, 48, 0.12)',
        dotClass: 'dot-orange',
        fill: true,
        data: pts.map((p) => p.net_tx),
      },
    ];
  });

  protected readonly pingSeries = computed<LineSeriesConfig[]>(() => {
    const pts = this.telemetry.history();
    return [
      {
        label: '1.1.1.1 (Cloudflare)',
        color: '#5fd0f0',
        bgColor: 'rgba(95, 208, 240, 0.1)',
        dotClass: 'dot-cyan',
        fill: false,
        data: pts.map((p) => p.ping_cf),
      },
      {
        label: '8.8.8.8 (Google)',
        color: '#fce344',
        bgColor: 'rgba(252, 227, 68, 0.1)',
        dotClass: 'dot-amber',
        fill: false,
        data: pts.map((p) => p.ping_google),
      },
    ];
  });

  protected readonly diskIoSeries = computed<LineSeriesConfig[]>(() => {
    const pts = this.telemetry.history();
    return [
      {
        label: 'Leitura',
        color: '#42d4b8',
        bgColor: 'rgba(66, 212, 184, 0.14)',
        dotClass: 'dot-teal',
        fill: true,
        data: pts.map((p) => p.disk_read),
      },
      {
        label: 'Escrita',
        color: '#ff5c6c',
        bgColor: 'rgba(255, 92, 108, 0.12)',
        dotClass: 'dot-red',
        fill: true,
        data: pts.map((p) => p.disk_write),
      },
    ];
  });

  ngOnInit(): void {
    this.telemetry.init();
  }

  onWindowChange(minutes: TimeWindowMinutes): void {
    if (minutes !== this.telemetry.windowMinutes()) {
      this.telemetry.loadHistory(minutes);
    }
  }

  onThresholdsSaved(updated: ThresholdConfig): void {
    this.telemetry.updateThresholdsState(updated);
  }
}
