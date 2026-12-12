import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ThresholdConfig } from '../../core/models/telemetry.models';
import { TelemetryService } from '../../core/services/telemetry.service';

@Component({
  selector: 'app-alerts-modal',
  standalone: true,
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div
        class="modal-overlay"
        id="alertsModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modalTitle"
        (click)="onBackdropClick($event)"
      >
        <div class="modal-card">
          <div class="modal-header">
            <h3 id="modalTitle">Configurar Limites de Alerta</h3>
            <button
              type="button"
              class="modal-close"
              id="btnCloseModal"
              aria-label="Fechar modal"
              (click)="closed.emit()"
            >
              &times;
            </button>
          </div>

          <form [formGroup]="form" (ngSubmit)="onSubmit()" class="modal-body">
            <div class="form-group">
              <label for="inputCpuMax">CPU Máxima (%)</label>
              <input
                type="number"
                id="inputCpuMax"
                formControlName="cpu_max"
                min="1"
                max="100"
                step="1"
                required
              />
            </div>

            <div class="form-group">
              <label for="inputRamMax">Memória RAM Máxima (%)</label>
              <input
                type="number"
                id="inputRamMax"
                formControlName="ram_max"
                min="1"
                max="100"
                step="1"
                required
              />
            </div>

            <div class="form-group">
              <label for="inputPingMax">Latência ICMP Máxima (ms)</label>
              <input
                type="number"
                id="inputPingMax"
                formControlName="ping_max"
                min="1"
                max="5000"
                step="1"
                required
              />
            </div>

            <div class="form-group">
              <label for="inputDiscordWebhook">Discord Webhook URL</label>
              <input
                type="url"
                id="inputDiscordWebhook"
                formControlName="discord_webhook_url"
                placeholder="https://discord.com/api/webhooks/..."
                autocomplete="off"
              />
            </div>

            <div class="webhook-test-row">
              <button
                type="button"
                class="action-btn"
                id="btnTestWebhook"
                [disabled]="testingWebhook()"
                (click)="onTestWebhook()"
              >
                <span aria-hidden="true">🔔</span>
                <span>Testar Webhook</span>
              </button>
              <span
                class="webhook-feedback"
                id="webhookFeedback"
                [class.ok]="feedbackKind() === 'ok'"
                [class.error]="feedbackKind() === 'error'"
                [class.pending]="feedbackKind() === 'pending'"
                role="status"
                aria-live="polite"
              >
                {{ feedbackMessage() }}
              </span>
            </div>

            <p class="modal-hint">
              Cooldown de 15 segundos por métrica para evitar flood no SQLite e no Discord.
              Pressione Esc para fechar.
            </p>

            <div class="modal-actions">
              <button type="button" class="action-btn" id="btnCancelModal" (click)="closed.emit()">
                Cancelar
              </button>
              <button
                type="submit"
                class="action-btn btn-primary"
                [disabled]="form.invalid || saving()"
              >
                {{ saving() ? 'Salvando...' : 'Salvar Limites' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styles: `
    .modal-overlay {
      position: fixed;
      inset: 0;
      background: rgba(5, 7, 10, 0.78);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 100;
      padding: 16px;
    }

    .modal-card {
      width: 100%;
      max-width: 430px;
      background-color: var(--bg-panel);
      border: 1px solid var(--border-hover);
      border-radius: 8px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);
      overflow: hidden;
    }

    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 16px;
      border-bottom: 1px solid var(--border-color);
    }

    .modal-header h3 {
      font-size: 15px;
      font-weight: 700;
    }

    .modal-close {
      background: transparent;
      border: 1px solid transparent;
      border-radius: 4px;
      color: var(--text-secondary);
      font-size: 20px;
      width: 30px;
      height: 30px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      line-height: 1;
    }

    .modal-close:hover {
      color: var(--text-primary);
      border-color: var(--border-color);
    }

    .modal-body {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .form-group label {
      font-size: 12.5px;
      color: var(--text-secondary);
      font-weight: 600;
    }

    .form-group input {
      background-color: var(--bg-input);
      border: 1px solid var(--border-color);
      border-radius: 4px;
      color: var(--text-primary);
      padding: 8px 10px;
      font-family: var(--font-mono);
      font-size: 13.5px;
      font-variant-numeric: tabular-nums;
    }

    .form-group input:focus {
      border-color: var(--accent-blue);
    }

    .webhook-test-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .webhook-feedback {
      font-size: 12px;
      font-weight: 600;
      min-height: 18px;
    }

    .webhook-feedback.ok {
      color: var(--accent-green);
    }

    .webhook-feedback.error {
      color: var(--accent-red);
    }

    .webhook-feedback.pending {
      color: var(--text-secondary);
    }

    .modal-hint {
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 4px;
    }
  `,
})
export class AlertsModalComponent {
  private readonly fb = inject(FormBuilder);
  private readonly telemetry = inject(TelemetryService);

  readonly open = input<boolean>(false);
  readonly thresholds = input.required<ThresholdConfig>();

  readonly closed = output<void>();
  readonly saved = output<ThresholdConfig>();

  readonly saving = signal<boolean>(false);
  readonly testingWebhook = signal<boolean>(false);
  readonly feedbackKind = signal<'' | 'ok' | 'error' | 'pending'>('');
  readonly feedbackMessage = signal<string>('');

  readonly form = this.fb.nonNullable.group({
    cpu_max: [85, [Validators.required, Validators.min(1), Validators.max(100)]],
    ram_max: [85, [Validators.required, Validators.min(1), Validators.max(100)]],
    ping_max: [120, [Validators.required, Validators.min(1), Validators.max(5000)]],
    discord_webhook_url: [''],
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        const cfg = this.thresholds();
        this.form.reset({
          cpu_max: cfg.cpu_max,
          ram_max: cfg.ram_max,
          ping_max: cfg.ping_max,
          discord_webhook_url: cfg.discord_webhook_url ?? '',
        });
        this.feedbackKind.set('');
        this.feedbackMessage.set('');
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.open()) {
      this.closed.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  onTestWebhook(): void {
    const url = (this.form.controls.discord_webhook_url.value || '').trim();
    this.testingWebhook.set(true);
    this.feedbackKind.set('pending');
    this.feedbackMessage.set('Enviando teste...');

    this.telemetry.testWebhook(url).subscribe((res) => {
      this.testingWebhook.set(false);
      if (res.status === 'ok') {
        this.feedbackKind.set('ok');
        this.feedbackMessage.set(`✓ ${res.message || 'Enviado com sucesso!'}`);
      } else {
        this.feedbackKind.set('error');
        this.feedbackMessage.set(`✕ ${res.detail || 'Falha ao enviar webhook.'}`);
      }
    });
  }

  onSubmit(): void {
    if (this.form.invalid) return;
    const raw = this.form.getRawValue();
    const payload: ThresholdConfig = {
      cpu_max: Number(raw.cpu_max),
      ram_max: Number(raw.ram_max),
      ping_max: Number(raw.ping_max),
      discord_webhook_url: (raw.discord_webhook_url || '').trim(),
    };

    this.saving.set(true);
    this.telemetry.saveThresholds(payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.saved.emit(res.thresholds ?? payload);
        this.closed.emit();
      },
      error: (err) => {
        this.saving.set(false);
        console.error('Failed to update thresholds:', err);
      },
    });
  }
}
