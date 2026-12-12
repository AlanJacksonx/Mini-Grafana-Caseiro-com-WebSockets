import { Injectable, signal } from '@angular/core';
import { ThemeMode } from '../models/telemetry.models';

const THEME_STORAGE_KEY = 'mini_grafana_theme';

export interface ChartThemePalette {
  grid: string;
  ticks: string;
  crosshair: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipTitle: string;
  tooltipBody: string;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<ThemeMode>('dark');

  constructor() {
    this.restoreTheme();
  }

  toggleTheme(): void {
    const next: ThemeMode = this.theme() === 'high-contrast' ? 'dark' : 'high-contrast';
    this.applyTheme(next);
  }

  applyTheme(mode: ThemeMode): void {
    const normalized: ThemeMode = mode === 'high-contrast' ? 'high-contrast' : 'dark';
    this.theme.set(normalized);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', normalized);
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }

  getChartPalette(mode: ThemeMode = this.theme()): ChartThemePalette {
    const isHighContrast = mode === 'high-contrast';
    return {
      grid: isHighContrast ? 'rgba(255, 255, 255, 0.25)' : 'rgba(46, 51, 61, 0.55)',
      ticks: isHighContrast ? '#ffffff' : '#98a2b3',
      crosshair: isHighContrast ? 'rgba(255, 230, 0, 0.85)' : 'rgba(188, 196, 208, 0.45)',
      tooltipBg: isHighContrast ? '#000000' : '#14161a',
      tooltipBorder: isHighContrast ? '#ffffff' : '#474f5e',
      tooltipTitle: '#ffffff',
      tooltipBody: isHighContrast ? '#ffffff' : '#dce1ea',
    };
  }

  private restoreTheme(): void {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'high-contrast' || saved === 'dark') {
        this.applyTheme(saved);
        return;
      }
    } catch {
      // Ignore storage errors
    }
    this.applyTheme('dark');
  }
}
