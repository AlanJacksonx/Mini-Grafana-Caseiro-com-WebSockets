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
import { Chart, ChartConfiguration, Plugin, registerables } from 'chart.js';
import { ThemeService } from '../../core/services/theme.service';

Chart.register(...registerables);

export interface LineSeriesConfig {
  label: string;
  color: string;
  bgColor: string;
  dotClass: string;
  fill: boolean;
  data: Array<number | null>;
}

@Component({
  selector: 'app-line-chart-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="panel chart-panel">
      <div class="panel-header">
        <h2>{{ title() }}</h2>
        <div class="panel-legend">
          @for (s of series(); track s.label) {
            <span class="legend-item">
              <i class="dot" [class]="s.dotClass" aria-hidden="true"></i>{{ s.label }}
            </span>
          }
        </div>
      </div>
      <div class="chart-wrapper">
        <canvas #canvas role="img" [attr.aria-label]="ariaLabel()"></canvas>
      </div>
    </article>
  `,
})
export class LineChartPanelComponent implements AfterViewInit, OnDestroy {
  private readonly themeService = inject(ThemeService);

  readonly title = input.required<string>();
  readonly ariaLabel = input.required<string>();
  readonly unit = input<string>('');
  readonly yMax = input<number | undefined>(undefined);
  readonly labels = input<string[]>([]);
  readonly series = input<LineSeriesConfig[]>([]);

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart: Chart<'line'> | null = null;

  constructor() {
    effect(() => {
      const lbls = this.labels();
      const sers = this.series();
      if (!this.chart) return;
      this.chart.data.labels = lbls;
      sers.forEach((s, idx) => {
        if (this.chart?.data.datasets[idx]) {
          this.chart.data.datasets[idx].data = s.data;
        }
      });
      this.chart.update('none');
    });

    effect(() => {
      const mode = this.themeService.theme();
      if (!this.chart) return;
      const palette = this.themeService.getChartPalette(mode);
      const scales = this.chart.options.scales;
      if (scales?.['x']) {
        if (scales['x'].grid) scales['x'].grid.color = palette.grid;
        if (scales['x'].ticks) scales['x'].ticks.color = palette.ticks;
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
    const unitSuffix = this.unit();
    const maxAxis = this.yMax();

    const verticalHoverLinePlugin: Plugin<'line'> = {
      id: 'verticalHoverLine',
      afterDatasetsDraw: (chart) => {
        const tooltip = chart.tooltip as unknown as {
          _active?: Array<{ element: { x: number } }>;
        };
        if (!tooltip?._active || tooltip._active.length === 0) return;
        const x = tooltip._active[0].element.x;
        const { chartArea, ctx } = chart;
        if (x < chartArea.left || x > chartArea.right) return;

        const currPalette = this.themeService.getChartPalette();
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = currPalette.crosshair;
        ctx.stroke();
        ctx.restore();
      },
    };

    const config: ChartConfiguration<'line'> = {
      type: 'line',
      plugins: [verticalHoverLinePlugin],
      data: {
        labels: this.labels(),
        datasets: this.series().map((s) => ({
          label: s.label,
          data: s.data,
          borderColor: s.color,
          backgroundColor: s.bgColor,
          fill: s.fill,
          spanGaps: false,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            backgroundColor: palette.tooltipBg,
            borderColor: palette.tooltipBorder,
            borderWidth: 1,
            titleColor: palette.tooltipTitle,
            bodyColor: palette.tooltipBody,
            padding: 9,
            displayColors: true,
            callbacks: {
              label: (ctx) => {
                const val = ctx.parsed.y;
                if (val === null || val === undefined) {
                  return ` ${ctx.dataset.label}: ✕ timeout`;
                }
                return ` ${ctx.dataset.label}: ${val}${unitSuffix}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { color: palette.grid },
            ticks: {
              color: palette.ticks,
              maxTicksLimit: 7,
              maxRotation: 0,
              font: { size: 10.5 },
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax: maxAxis,
            max: maxAxis === 100 ? 100 : undefined,
            grid: { color: palette.grid },
            ticks: {
              color: palette.ticks,
              font: { size: 10.5 },
              callback: (v) => `${v}${unitSuffix}`,
            },
          },
        },
        elements: {
          point: { radius: 0, hoverRadius: 4, hitRadius: 10 },
          line: { tension: 0.25, borderWidth: 2 },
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
