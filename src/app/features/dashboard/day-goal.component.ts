import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DayMeal, isEaten, nutrition, total } from './day';

/** Every meal is a part of the bar: eaten, planned, and what is still missing for the goal. */
@Component({
  selector: 'app-day-goal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, RouterLink],
  template: `
    @let protein = bars().protein;
    @let calories = bars().calories;
    <section aria-label="Tagesziel" data-testid="day-goal">
      <div class="head">
        <span>Protein</span>
        @if (protein.goal) { <span class="aside">Ziel {{ protein.goal | number }} g</span> }
        @else { <a routerLink="/settings">Ziel festlegen</a> }
      </div>
      <div class="bar" aria-hidden="true">
        @for (part of protein.parts; track part.key) {
          <i [class.eaten]="part.eaten" [style.flex-grow]="part.value"></i>
        }
        @if (protein.gap) { <i class="gap" [style.flex-grow]="protein.gap"></i> }
        @if (protein.mark) { <u [style.left.%]="protein.mark"></u> }
      </div>
      <dl>
        <div>
          <dd>@for (value of [protein.eaten]; track value) { <span class="pop">{{ value | number }}</span> } g</dd>
          <dt class="eaten">gegessen</dt>
        </div>
        @if (protein.planned) {
          <div><dd>{{ protein.planned | number }} g</dd><dt class="planned">geplant</dt></div>
        }
        @if (protein.gap) {
          <div><dd>{{ protein.gap | number }} g</dd><dt>fehlen</dt></div>
        } @else if (protein.goal) {
          <div class="reached"><dd aria-hidden="true">✓</dd><dt>{{ protein.planned ? 'reicht fürs Ziel' : 'Ziel erreicht' }}</dt></div>
        }
      </dl>
      <div class="head minor">
        <span>Kalorien</span>
        <span class="aside"><b>{{ calories.eaten | number }}</b>{{ calories.goal ? ' von ' + (calories.goal | number:'1.0-0') : '' }} kcal</span>
      </div>
      <div class="bar minor" aria-hidden="true">
        @for (part of calories.parts; track part.key) {
          <i [class.eaten]="part.eaten" [style.flex-grow]="part.value"></i>
        }
        @if (calories.gap) { <i class="gap" [style.flex-grow]="calories.gap"></i> }
        @if (calories.mark) { <u [style.left.%]="calories.mark"></u> }
      </div>
    </section>
  `,
  styles: `
    :host { display: block; padding: 0 4px; font-variant-numeric: tabular-nums; }
    .head { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 6px; font: var(--text-subhead-strong); }
    .head a { margin-block: -12px; padding-block: 12px; color: var(--tint-text); text-decoration: none; }
    .head.minor { margin: 12px 0 4px; }
    .aside { color: var(--label-2); font: var(--text-subhead); }
    b { color: var(--label); font-weight: 600; }
    .bar { position: relative; display: flex; gap: 3px; height: 12px; }
    .bar.minor { height: 6px; }
    .bar i {
      flex: 0 0 0;
      min-width: 2px;
      border-radius: 3px;
      background: linear-gradient(var(--tint), var(--tint)) no-repeat 0 0 / 0 100% var(--planned);
      transition: background-size 520ms cubic-bezier(0.2, 0.8, 0.2, 1), flex-grow 300ms ease;
    }
    .bar .eaten { background-size: 100% 100%; }
    .bar .gap { background: var(--fill-strong); }
    .bar i:first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; }
    .bar i:last-of-type { border-top-right-radius: 6px; border-bottom-right-radius: 6px; }
    /* The goal, once more is planned or eaten than it asks for. */
    .bar u { position: absolute; top: -4px; bottom: -4px; width: 2px; border-radius: 1px; background: var(--label); box-shadow: 0 0 0 2px var(--bg); }
    dl { display: grid; grid-template-columns: repeat(3, 1fr); margin: 8px 0 0; }
    dl div { display: grid; }
    dd { margin: 0; font: var(--text-title2); font-family: var(--font-rounded); }
    dt { display: flex; align-items: center; order: 1; gap: 5px; color: var(--label-2); font: var(--text-footnote); }
    dt::before { width: 9px; height: 9px; border-radius: 3px; background: var(--fill-strong); content: ''; }
    dt.eaten::before { background: var(--tint); }
    dt.planned::before { background: var(--planned); }
    .reached, .reached dt { color: var(--green); font-weight: 600; }
    .reached dt::before { display: none; }
    .pop { display: inline-block; animation: pop 220ms ease-out; }
    @keyframes pop { from { opacity: 0.4; transform: scale(0.8); } }
  `,
})
export class DayGoalComponent {
  readonly meals = input.required<DayMeal[]>();
  readonly proteinGoal = input<number | null>(null);
  readonly calorieGoal = input<number | null>(null);

  readonly bars = computed(() => ({
    protein: this.bar('protein', this.proteinGoal()),
    calories: this.bar('calories', this.calorieGoal()),
  }));

  private bar(key: 'protein' | 'calories', target: number | null) {
    const goal = Math.round(target ?? 0);
    const counted = this.meals().filter((meal) => !meal.skipped);
    const eaten = total(counted.filter(isEaten), key);
    const planned = total(counted, key) - eaten;
    const share = (100 * goal) / Math.max(1, eaten + planned);
    return {
      goal,
      eaten,
      planned,
      gap: Math.max(0, goal - eaten - planned),
      mark: goal && share < 97 ? share : null,
      parts: [...counted.filter(isEaten), ...counted.filter((meal) => !isEaten(meal))]
        .map((meal) => ({ key: meal.key, eaten: isEaten(meal), value: nutrition(meal, key) })),
    };
  }
}
