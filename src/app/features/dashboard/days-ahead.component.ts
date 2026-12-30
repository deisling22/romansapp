import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { MEAL_SLOT_LABELS, ScheduleDay, ScheduledMeal } from '../../core/models';
import { dayLabel, missingIngredients, nutrition, total } from './day';

/** One line per day: with five meals a day a plain list would hide the rest of the screen. */
@Component({
  selector: 'app-days-ahead',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 id="days-ahead-title">Die nächsten Tage</h2>
    @for (day of rows(); track day.label) {
      <details>
        <summary>
          <strong>{{ day.label }}</strong>
          <span class="photos" aria-hidden="true">
            @for (meal of day.meals.slice(0, 5); track $index) { <img [src]="imageUrl(meal.imageUrl, meal.dishName)" alt="" loading="lazy" /> }
          </span>
          <span class="figures">
            <b>{{ day.protein }} g</b>
            @if (day.gap) { {{ day.gap }} g fehlen } @else if (proteinGoal()) { reicht fürs Ziel }
          </span>
        </summary>
        <ul>
          @for (meal of day.meals; track $index) {
            <li>
              <button type="button" (click)="opened.emit(meal)">
                <img [src]="imageUrl(meal.imageUrl, meal.dishName)" alt="" loading="lazy" />
                <span class="copy">
                  <small>{{ slotLabels[meal.mealSlot] }}{{ state(meal) }}</small>
                  <strong>{{ meal.dishName }}</strong>
                </span>
                <b>{{ nutrition(meal, 'protein') }} g</b>
              </button>
            </li>
          }
        </ul>
      </details>
    }
  `,
  styles: `
    @use '../../../styles/ios';
    h2 { @include ios.section-title; margin-bottom: 0; }
    details + details { border-top: 0.5px solid var(--separator); }
    summary { min-height: 60px; padding: 0 4px; }
    summary > strong { flex: 1; font: var(--text-headline); }
    /* The arrow of the global summary style would otherwise take the free space. */
    summary::after { margin-left: 0; }
    /* As many photos as fit; the others wrap and are hidden. */
    .photos { display: flex; flex-wrap: wrap; justify-content: flex-end; min-width: 0; height: 34px; overflow: hidden; }
    .photos img { @include ios.thumb(34px); box-sizing: border-box; border: 2px solid var(--bg); border-radius: 50%; }
    .photos img + img { margin-left: -10px; }
    .figures { display: grid; justify-items: end; color: var(--label-2); font: var(--text-caption); font-variant-numeric: tabular-nums; white-space: nowrap; }
    b { color: var(--label); font: var(--text-headline); font-variant-numeric: tabular-nums; white-space: nowrap; }
    ul { display: grid; margin: 0 0 10px; padding: 0; list-style: none; }
    button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 52px; padding: 4px; border: 0; background: transparent; color: inherit; cursor: pointer; text-align: left; }
    button:active { opacity: 0.6; }
    button img { @include ios.thumb(40px); }
    .copy { display: grid; flex: 1; min-width: 0; }
    .copy strong { overflow: hidden; font: var(--text-subhead-strong); text-overflow: ellipsis; }
    small { color: var(--label-2); font: var(--text-caption); }
    button b { font: var(--text-subhead-strong); }
  `,
})
export class DaysAheadComponent {
  readonly days = input.required<ScheduleDay[]>();
  readonly proteinGoal = input<number | null>(null);
  readonly opened = output<ScheduledMeal>();

  readonly slotLabels = MEAL_SLOT_LABELS;
  readonly imageUrl = toAbsoluteImageUrl;
  readonly nutrition = nutrition;
  readonly rows = computed(() => this.days().filter((day) => day.meals.length).map((day) => {
    const protein = total(day.meals, 'protein');
    return {
      label: dayLabel(day), meals: day.meals, protein,
      gap: Math.max(0, Math.round(this.proteinGoal() ?? 0) - protein),
    };
  }));

  state(meal: ScheduledMeal): string {
    if (meal.status === 'LEFTOVERS') {
      return ' · Reste';
    }
    const missing = missingIngredients(meal);
    return !missing.length ? '' : missing.length === 1 ? ` · ${missing[0]} fehlt` : ` · ${missing.length} Zutaten fehlen`;
  }
}
