import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** Minus, value, plus: for small numbers that are quicker to nudge than to type. */
@Component({
  selector: 'app-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <button type="button" [attr.aria-label]="decreaseLabel()" [disabled]="value() <= min()" (click)="value.set(value() - step())">−</button>
    <span class="value" aria-live="polite">
      @for (current of [value()]; track current) {
        <span>{{ current | number:'1.0-1' }}</span>
      }
      {{ value() === 1 ? singular() : plural() }}
    </span>
    <button type="button" [attr.aria-label]="increaseLabel()" [disabled]="value() >= max()" (click)="value.set(value() + step())">+</button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-radius: var(--radius-m);
      background: var(--surface-2);
      padding: 4px;
    }
    button {
      flex: none;
      width: 48px;
      height: 44px;
      border: 0;
      border-radius: 12px;
      background: var(--bg);
      color: var(--tint-text);
      cursor: pointer;
      font: var(--text-title2);
      transition: transform 0.15s ease, opacity 0.15s ease;
    }
    button:active:not(:disabled) { transform: scale(0.92); }
    button:disabled { cursor: default; opacity: 0.35; }
    .value { color: var(--label); font: var(--text-headline); white-space: nowrap; }
    .value span { display: inline-block; animation: value-pop 180ms ease-out; }
    @keyframes value-pop { from { opacity: 0.4; transform: scale(0.7); } }
  `,
  host: { role: 'group', '[attr.aria-label]': 'label()' },
})
export class StepperComponent {
  readonly value = model.required<number>();
  readonly min = input(1);
  readonly max = input(12);
  readonly step = input(1);
  readonly label = input.required<string>();
  readonly singular = input('');
  readonly plural = input('');
  readonly decreaseLabel = input.required<string>();
  readonly increaseLabel = input.required<string>();
}
