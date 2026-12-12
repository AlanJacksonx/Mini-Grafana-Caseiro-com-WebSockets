import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
import { ThemeService } from '../../core/services/theme.service';

Chart.register(...registerables);

@Component({
  selector: 'app-cores-chart-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel bottom-panel">
      <div class="panel-header">
        <h2>Carga por Núcleo / Thread (%)</h2>
        <div class="panel-legend">
          <span class="legend-item"><i class="dot dot-blue" aria-hidden="true"></i>&le;50%</span>
          <span class="legend-item"><i class="dot dot-orange" aria-hidden="true"></i>&gt;50%</span>
          <span class="legend-item"><i class="dot dot-red" aria-hidden="true"></i>&gt;80%</span>
        </div>
      </div>
      <div class="chart-wrapper bottom-chart-wrapper">
        <canvas #canvas role="img" aria-label="Gráfico de barras de carga por núcleo da CPU"></canvas>
      </div>
    </article>
  `,
})
export class CoresChartPanelComponent implements AfterViewInit, OnDestroy {
  private readonly themeService = inject(ThemeService);

  readonly cores = input<number[]>([]);

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart<'bar'> | null = null;

  constructor() {
    effect(() => {
      const data = this.cores();
      if (!this.chart || data.length === 0) return;
      this.chart.data.labels = data.map((_, i) => `C${i}`);
      this.chart.data.datasets[0].data = data;
      this.chart.data.datasets[0].backgroundColor = data.map((val) => {
        if (val > 80) return '#ff5c6c';
        if (val > 50) return '#ff9830';
        return '#639cf5';
      });
      this.chart.update('none');
    });

    effect(() => {
      const mode = this.themeService.theme();
      if (!this.chart) return;
      const palette = this.themeService.getChartPalette(mode);
      const scales = this.chart.options.scales;
      if (scales?.['x']?.ticks) {
        scales['x'].ticks.color = palette.ticks;
      }
      if (scales?.['y']) {
        if (scales['y'].grid) scales['y'].grid.color = palette.grid;
        if (scales['y'].ticks) scales['y'].ticks.color = palette.ticks;
      }
      const tooltip = this.chart.options.plugins?.tooltip;
      if (tooltip) {
        tooltip.backgroundColor = palette.tooltipBg;
        tooltip.borderColor = palette.tooltipBorder;
        tooltip.titleColor = palette.tooltipTitle;
        tooltip.bodyColor = palette.tooltipBody;
      }
      this.chart.update('none');
    });
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef().nativeElement;
    const palette = this.themeService.getChartPalette();

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Uso (%)',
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
            backgroundColor: palette.tooltipBg,
            borderColor: palette.tooltipBorder,
            borderWidth: 1,
            titleColor: palette.tooltipTitle,
            bodyColor: palette.tooltipBody,
            callbacks: {
              label: (ctx) => ` Carga: ${ctx.parsed.y}%`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: palette.ticks, font: { size: 10.5 } },
          },
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: palette.grid },
            ticks: {
              color: palette.ticks,
              font: { size: 10.5 },
              callback: (v) => `${v}%`,
            },
          },
        },
      },
    };

    this.chart = new Chart(canvas, config);
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
    this.chart = null;
  }
}
