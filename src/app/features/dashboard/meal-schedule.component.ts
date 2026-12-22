import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, Observable, Subject, catchError, concatMap, defer, finalize, tap } from 'rxjs';
import { DashboardApiService } from '../../core/dashboard-api.service';
import { GamificationService } from '../../core/gamification.service';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { EntryPosition, Home, MEAL_SLOT_LABELS, ReplacementSuggestion, Schedule, ScheduleDay, ScheduledMeal } from '../../core/models';
import { NotificationService } from '../../core/notification.service';
import { OnboardingService } from '../../core/onboarding.service';
import { ScheduleApiService } from '../../core/schedule-api.service';
import { GrowPhotoDirective } from '../../shared/grow-photo.directive';
import { injectGlide, injectReveal } from '../../shared/motion';
import { StepperComponent } from '../../shared/stepper.component';
import { SwipeActionsDirective } from '../../shared/swipe-actions.directive';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';

const REMINDER_STORAGE_KEY = 'mealSchedule.lastReminderDate';
const SWIPED_STORAGE_KEY = 'mealSchedule.swiped';

type Panel = { key: string; type: 'swap' | 'replace' };
type MealRow = { key: string; day: ScheduleDay; meal: ScheduledMeal };

@Component({
    selector: 'app-meal-schedule',
    templateUrl: './meal-schedule.component.html',
    styleUrls: ['./meal-schedule.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        RouterLink,
        DatePipe,
        DecimalPipe,
        NgTemplateOutlet,
        StepperComponent,
        SwipeActionsDirective,
        GrowPhotoDirective,
    ],
})
export class MealScheduleComponent implements OnChanges {
  /** The start screen loads plan, figures and suggestions together and hands the plan in. */
  @Input() schedule: Schedule | null = null;
  @Input() loading = true;
  /** A snapshot is on screen while the server answer is still on its way. */
  @Input() refreshing = false;
  @Input() loadError = '';
  /**
   * Something changed on the server. If the answer already carried the fresh screen state it is passed
   * along; otherwise the parent reloads.
   */
  @Output() readonly changed = new EventEmitter<Home | undefined>();

  readonly slotLabels = MEAL_SLOT_LABELS;
  busyKey: string | null = null;
  generatingList = false;
  panel: Panel | null = null;
  /** Meal card whose secondary actions are open. */
  menuKey: string | null = null;
  suggestions: ReplacementSuggestion[] = [];
  suggestionsLoading = false;
  shoppingDays = 0;
  swipeHint = !localStorage.getItem(SWIPED_STORAGE_KEY);

  private shoppingDaysTouched = false;
  /** Call before the rows change: they glide to their new place. */
  private readonly glide = injectGlide();
  private readonly reveal = injectReveal();
  /** Moves are shown at once and sent one after the other. */
  private readonly moves = new Subject<Observable<unknown>>();
  private readonly movingIds = new Set<number>();

  constructor(
    private readonly scheduleApi: ScheduleApiService,
    private readonly dashboardApi: DashboardApiService,
    private readonly gamification: GamificationService,
    private readonly notifications: NotificationService,
    private readonly router: Router,
    readonly onboarding: OnboardingService,
  ) {
    this.moves.pipe(concatMap((move) => move)).subscribe();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['schedule'] || !this.schedule) {
      return;
    }
    if (!this.shoppingDaysTouched) {
      this.shoppingDays = this.schedule.shoppingWindowDays;
    }
    this.glide();
    if (!this.refreshing) {
      this.remindOncePerDay(this.schedule);
    }
  }

  get focusDays(): ScheduleDay[] {
    return this.schedule?.days.slice(0, 2) ?? [];
  }

  get laterRows(): MealRow[] {
    return this.schedule?.days.slice(2).flatMap((day) => day.meals.map((meal, index) => ({
      key: this.mealKey(meal, index), day, meal,
    }))) ?? [];
  }

  get hasMeals(): boolean {
    return this.schedule?.days.some((day) => day.meals.length > 0) ?? false;
  }

  get severalSlots(): boolean {
    return new Set(this.schedule?.days.flatMap((day) => day.meals.map((meal) => meal.mealSlot))).size > 1;
  }

  /** Position of the line "Einkauf bis hier" in the later rows. */
  get shoppingLineIndex(): number {
    return this.laterRows.filter((row) => row.day.dayOffset < this.shoppingDays).length;
  }

  get shoppingMeals(): ScheduledMeal[] {
    return this.schedule?.days.slice(0, this.shoppingDays)
      .flatMap((day) => day.meals.filter((meal) => meal.status === 'PLANNED')) ?? [];
  }

  get shoppingMissingCount(): number {
    return new Set(this.shoppingMeals.flatMap((meal) => this.missing(meal))).size;
  }

  setShoppingDays(days: number): void {
    this.shoppingDaysTouched = true;
    this.shoppingDays = days;
    this.glide();
  }

  /** The plan repeats: only the first occurrence can be moved, and only if another dish could take its place. */
  isMovable(meal: ScheduledMeal): boolean {
    const planned = this.plannedMeals(meal);
    return planned.find((entry) => entry.planEntryId === meal.planEntryId) === meal
      && planned.some((entry) => entry.planEntryId !== meal.planEntryId);
  }

  dayLabel(day: ScheduleDay): string {
    switch (day.dayOffset) {
      case 0:
        return 'Heute';
      case 1:
        return 'Morgen';
      case 2:
        return 'Übermorgen';
      default:
        return new Intl.DateTimeFormat('de-DE', { weekday: 'long' }).format(new Date(`${day.date}T12:00`));
    }
  }

  /** Stays the same while a dish moves through the days, so it can glide to its new place. */
  mealKey(meal: ScheduledMeal, index: number): string {
    const occurrence = this.plannedMeals(meal).filter((entry) => entry.planEntryId === meal.planEntryId).indexOf(meal);
    return occurrence >= 0 ? `${meal.planEntryId}-${occurrence}` : `${meal.dayOffset}-${meal.mealSlot}-${index}`;
  }

  readonly imageUrl = toAbsoluteImageUrl;

  missing(meal: ScheduledMeal): string[] {
    return meal.missingIngredients
      .filter((ingredient) => ingredient.uncoveredQuantity > 0)
      .map((ingredient) => ingredient.ingredientName);
  }

  missingNames(meal: ScheduledMeal): string {
    const names = this.missing(meal);
    return names.length > 4 ? `${names.slice(0, 3).join(', ')} und ${names.length - 3} weitere` : names.join(', ');
  }

  missingLabel(meal: ScheduledMeal): string {
    const count = this.missing(meal).length;
    return count === 1 ? '1 Zutat' : `${count} Zutaten`;
  }

  swapOptions(meal: ScheduledMeal): ScheduledMeal[] {
    const seen = new Set<number>([meal.planEntryId ?? -1]);
    const options: ScheduledMeal[] = [];
    for (const day of this.schedule?.days ?? []) {
      for (const candidate of day.meals) {
        if (candidate.status === 'PLANNED' && candidate.planEntryId !== null && !seen.has(candidate.planEntryId)) {
          seen.add(candidate.planEntryId);
          options.push(candidate);
        }
      }
    }
    return options;
  }

  optionLabel(option: ScheduledMeal): string {
    const day = this.schedule?.days[option.dayOffset];
    return `${day ? this.dayLabel(day) : ''} · ${this.slotLabels[option.mealSlot]}: ${option.dishName}`;
  }

  toggleMenu(key: string): void {
    this.glide();
    this.menuKey = this.menuKey === key ? null : key;
    this.panel = null;
    this.reveal('.more-menu');
  }

  togglePanel(key: string, type: Panel['type'], meal: ScheduledMeal): void {
    this.glide();
    if (this.panel?.key === key && this.panel.type === type) {
      this.panel = null;
      return;
    }
    this.panel = { key, type };
    this.reveal('.panel');
    if (type === 'replace' && meal.planEntryId !== null) {
      this.suggestions = [];
      this.suggestionsLoading = true;
      this.scheduleApi.getReplacementSuggestions(meal.planEntryId).subscribe({
        next: (suggestions) => {
          this.glide();
          this.suggestions = suggestions;
          this.suggestionsLoading = false;
          this.reveal('.panel');
        },
        error: () => {
          this.suggestionsLoading = false;
          this.notifications.show('Es konnten keine Ersatzgerichte geladen werden.');
        },
      });
    }
  }

  cook(meal: ScheduledMeal, key: string): void {
    if (meal.planEntryId === null) {
      return;
    }
    if (this.busyKey) {
      return;
    }
    // Shown as cooked immediately; the reload after the server answer brings the shifted plan.
    const previousStatus = meal.status;
    this.glide();
    meal.status = 'COOKED';
    this.run(
      key,
      this.dashboardApi.markCookedForHome(meal.planEntryId),
      `${meal.dishName} ist als gekocht gespeichert.`,
      () => void this.gamification.record('COOK_DISH', String(meal.dishId)),
      () => (meal.status = previousStatus),
      true,
    );
  }

  swipe(meal: ScheduledMeal, toEnd: boolean): void {
    localStorage.setItem(SWIPED_STORAGE_KEY, 'true');
    this.swipeHint = false;
    this.move(meal, toEnd);
  }

  /** To the end of the plan or to the front; shown at once, with a way back. */
  move(meal: ScheduledMeal, toEnd: boolean): void {
    const entryId = meal.planEntryId;
    if (entryId === null || this.busyKey || this.movingIds.has(entryId)) {
      return;
    }
    const before = this.schedule;
    let previousPosition: EntryPosition | undefined;
    this.movingIds.add(entryId);
    this.menuKey = null;
    this.panel = null;
    this.glide();
    this.schedule = this.reordered(meal, toEnd);
    this.notifications.show(
      toEnd ? `${meal.dishName} wurde ans Ende verschoben.` : `${meal.dishName} ist als Nächstes dran.`,
      'success',
      6000,
      {
        label: 'Rückgängig',
        run: () => this.enqueue(entryId, defer(() => previousPosition
          ? this.scheduleApi.restorePosition(entryId, previousPosition) : EMPTY)),
      },
    );
    this.enqueue(
      entryId,
      (toEnd ? this.scheduleApi.skip(entryId) : this.scheduleApi.cookNext(entryId))
        .pipe(tap((position) => (previousPosition = position))),
      () => {
        this.glide();
        this.schedule = before;
        this.notifications.dismiss();
      },
    );
  }

  swap(meal: ScheduledMeal, key: string, otherEntryId: string): void {
    if (meal.planEntryId !== null && otherEntryId) {
      this.run(key, this.scheduleApi.swap(meal.planEntryId, Number(otherEntryId)), 'Gerichte wurden getauscht.');
    }
  }

  replace(meal: ScheduledMeal, key: string, suggestion: ReplacementSuggestion): void {
    if (meal.planEntryId !== null) {
      this.run(
        key,
        this.scheduleApi.replaceDish(meal.planEntryId, suggestion.dishId),
        `${meal.dishName} wurde durch ${suggestion.name} ersetzt.`,
      );
    }
  }

  addMissing(meal: ScheduledMeal, key: string): void {
    if (meal.planEntryId !== null) {
      this.run(
        key,
        this.scheduleApi.addMissingToShoppingList(meal.planEntryId),
        `Fehlende Zutaten für ${meal.dishName} stehen auf der Einkaufsliste.`,
      );
    }
  }

  generateShoppingList(): void {
    if (this.generatingList) {
      return;
    }
    this.generatingList = true;
    this.scheduleApi.generateUpcomingShoppingList(this.shoppingDays).subscribe({
      next: () => {
        this.generatingList = false;
        void this.router.navigate(['/shopping-list']);
      },
      error: () => {
        this.generatingList = false;
        this.notifications.show('Die Einkaufsliste konnte nicht erstellt werden.');
      },
    });
  }

  private enqueue(entryId: number, request: Observable<unknown>, rollback?: () => void): void {
    this.movingIds.add(entryId);
    this.moves.next(request.pipe(
      catchError(() => {
        rollback?.();
        this.notifications.show('Die Änderung konnte nicht gespeichert werden.');
        return EMPTY;
      }),
      finalize(() => {
        this.movingIds.delete(entryId);
        // Reloading in between would briefly bring back the old order.
        if (!this.movingIds.size) {
          this.changed.emit(undefined);
        }
      }),
    ));
  }

  private plannedMeals(sample: ScheduledMeal): ScheduledMeal[] {
    return this.schedule?.days.flatMap((day) => day.meals.filter((meal) =>
      meal.status === 'PLANNED' && meal.planEntryId !== null && meal.mealSlot === sample.mealSlot)) ?? [];
  }

  /** Preview of the new order until the server answers with the exact plan. */
  private reordered(moved: ScheduledMeal, toEnd: boolean): Schedule | null {
    const places = this.plannedMeals(moved);
    const others = places.filter((meal, index) => meal.planEntryId !== moved.planEntryId
      && places.findIndex((entry) => entry.planEntryId === meal.planEntryId) === index);
    const order = toEnd ? [...others, moved] : [moved, ...others];
    return this.schedule && {
      ...this.schedule,
      days: this.schedule.days.map((day) => ({
        ...day,
        meals: day.meals.map((meal) => {
          const place = places.indexOf(meal);
          return place < 0 ? meal : {
            ...order[place % order.length], dayOffset: meal.dayOffset, nextToCook: meal.nextToCook,
          };
        }),
      })),
    };
  }

  private run(
    key: string,
    request: Observable<unknown>,
    success: string,
    afterSuccess?: () => void,
    rollback?: () => void,
    answerIsHome = false,
  ): void {
    if (this.busyKey) {
      return;
    }
    this.busyKey = key;
    request.subscribe({
      next: (answer) => {
        afterSuccess?.();
        this.busyKey = null;
        this.glide();
        this.panel = null;
        this.menuKey = null;
        this.notifications.show(success, 'success');
        this.changed.emit(answerIsHome ? (answer as Home) : undefined);
      },
      error: () => {
        rollback?.();
        this.busyKey = null;
        this.notifications.show('Die Änderung konnte nicht gespeichert werden.');
      },
    });
  }

  // Real push needs VAPID/APNs credentials (see ki-anleitungen/07); until then remind in-app once per day.
  private remindOncePerDay(schedule: Schedule): void {
    const todayKey = schedule.days[0]?.date;
    if (!todayKey || localStorage.getItem(REMINDER_STORAGE_KEY) === todayKey) {
      return;
    }
    const tomorrowPrep = (schedule.days[1]?.meals ?? []).filter((meal) => meal.status === 'PLANNED' && meal.advancePrepNote);
    if (!tomorrowPrep.length) {
      return;
    }
    localStorage.setItem(REMINDER_STORAGE_KEY, todayKey);
    this.notifications.show(`Für morgen vorbereiten: ${tomorrowPrep.map((meal) => meal.advancePrepNote).join('; ')}`, 'info', 8000);
  }
}
