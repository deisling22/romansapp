import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { MEAL_SLOT_LABELS, ReplacementSuggestion, Schedule, ScheduledMeal } from '../../core/models';
import { roundUp } from '../../core/round-up';
import { ScheduleApiService } from '../../core/schedule-api.service';
import { BottomSheetComponent } from '../../shared/bottom-sheet.component';
import { StepperComponent } from '../../shared/stepper.component';
import { DayMeal, alternatives, dayLabel, isEaten, missingIngredients, nutrition } from './day';

export type MealAction =
  /** This dish of the plan comes next; the one whose turn it is waits. */
  | { type: 'pick'; meal: ScheduledMeal }
  | { type: 'replace'; dish: ReplacementSuggestion }
  | { type: 'toEnd' | 'shop' | 'skip' | 'unskip' | 'takeBack' };

/** Everything about one meal beyond ticking it off; for today and for the coming days. */
@Component({
  selector: 'app-meal-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheetComponent, DecimalPipe, RouterLink, StepperComponent],
  templateUrl: './meal-sheet.component.html',
  styleUrl: './meal-sheet.component.scss',
})
export class MealSheetComponent {
  readonly meal = input.required<DayMeal>();
  readonly schedule = input.required<Schedule>();
  /** Nothing has been eaten in the slot of this meal yet, so a later dish can still come today. */
  readonly slotOpen = input(false);

  readonly portionsChange = output<number>();
  readonly action = output<MealAction>();
  readonly closed = output<void>();

  readonly slotLabels = MEAL_SLOT_LABELS;
  readonly imageUrl = toAbsoluteImageUrl;
  readonly nutrition = nutrition;
  readonly suggestions = signal<ReplacementSuggestion[] | null>(null);
  readonly failed = signal(false);

  private readonly sheet = viewChild.required(BottomSheetComponent);
  private requested = false;

  readonly today = computed(() => this.meal().dayOffset === 0);
  readonly eaten = computed(() => isEaten(this.meal()));
  readonly missing = computed(() => missingIngredients(this.meal()));
  readonly when = computed(() => {
    const day = this.schedule().days[this.meal().dayOffset];
    return this.today() ? '' : `${dayLabel(day)} · `;
  });
  /** Other dishes of the plan with the day they are due. */
  readonly others = computed(() => alternatives(this.schedule(), this.meal())
    .filter(({ planEntryId }) => planEntryId !== this.meal().planEntryId)
    .slice(0, 4)
    .map((meal) => ({ meal, day: dayLabel(this.schedule().days[meal.dayOffset]) })));

  constructor(private readonly scheduleApi: ScheduleApiService) {}

  /** The figures of the other dish at the portions chosen here, and how they compare. */
  protein(dish: { protein: number }): { value: number; difference: string } {
    const value = roundUp(dish.protein * this.meal().personPortions);
    const difference = value - nutrition(this.meal(), 'protein');
    return { value, difference: difference ? `${difference > 0 ? '+' : '−'}${Math.abs(difference)} g` : 'gleich viel' };
  }

  loadSuggestions(): void {
    const { planEntryId } = this.meal();
    if (planEntryId === null || this.requested) {
      return;
    }
    this.requested = true;
    this.failed.set(false);
    this.scheduleApi.getReplacementSuggestions(planEntryId).subscribe({
      next: (suggestions) => this.suggestions.set(suggestions.slice(0, 6)),
      error: () => {
        this.requested = false;
        this.failed.set(true);
      },
    });
  }

  /** The sheet leaves first, so the change can be seen on the page behind it. */
  choose(action: MealAction): void {
    this.sheet().close();
    this.action.emit(action);
  }
}
