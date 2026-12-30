import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnChanges, afterNextRender, computed, inject, input,
  linkedSignal, signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { GamificationService } from '../../core/gamification.service';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { EatenMeal, MealLogService } from '../../core/meal-log.service';
import { Home, MEAL_SLOT_LABELS, ScheduledMeal, Snack } from '../../core/models';
import { NotificationService } from '../../core/notification.service';
import { OnboardingService } from '../../core/onboarding.service';
import { roundUp } from '../../core/round-up';
import { ScheduleApiService } from '../../core/schedule-api.service';
import { GrowPhotoDirective } from '../../shared/grow-photo.directive';
import { injectGlide } from '../../shared/motion';
import {
  DayMeal, DayNotes, byFit, dayMeals, isEaten, isOver, laterSlot, missingIngredients, nextMeal, nutrition, quickChoices,
  snackMeal, snackSlot, total,
} from './day';
import { DayGoalComponent } from './day-goal.component';
import { DayNotesService } from './day-notes.service';
import { DaysAheadComponent } from './days-ahead.component';
import type { MealAction } from './meal-sheet.component';
import { MealSheetComponent } from './meal-sheet.component';
import { SnackSheetComponent } from './snack-sheet.component';

const UNDO_MS = 6000;
/** Other meals slide under the finger; the second half of a double tap must not tick them off as well. */
const DOUBLE_TAP_MS = 500;
/** With more eaten meals the older ones share a line, so "Gegessen" stays in reach. */
const MAX_EATEN_ROWS = 4;
const RECENT_ROWS = 2;
const EVENING_HOUR = 20;

/** The day as a checklist for people who track what they eat. */
@Component({
  selector: 'app-day-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe, RouterLink, GrowPhotoDirective, DayGoalComponent, DaysAheadComponent, MealSheetComponent, SnackSheetComponent,
  ],
  templateUrl: './day-view.component.html',
  styleUrl: './day-view.component.scss',
})
export class DayViewComponent implements OnChanges {
  readonly home = input.required<Home>();
  /** Decides what is next; changes at least every minute. */
  readonly now = input.required<Date>();

  private readonly mealLog = inject(MealLogService);
  private readonly scheduleApi = inject(ScheduleApiService);
  private readonly notifications = inject(NotificationService);
  private readonly gamification = inject(GamificationService);
  private readonly dayNotes = inject(DayNotesService);
  readonly onboarding = inject(OnboardingService);
  private readonly glide = injectGlide();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly slotLabels = MEAL_SLOT_LABELS;
  readonly imageUrl = toAbsoluteImageUrl;
  readonly nutrition = nutrition;
  readonly roundUp = roundUp;
  readonly isEaten = isEaten;

  readonly unfolded = signal(false);
  readonly settling = signal(false);
  private settleTimer?: ReturnType<typeof setTimeout>;
  readonly snackSheet = this.mealLog.snackSheet;
  /** Meal of the open sheet: today's by key, because it changes while the sheet is open, or one of a later day. */
  private readonly sheetKey = signal<string | null>(null);
  private readonly sheetAhead = signal<ScheduledMeal | null>(null);

  readonly schedule = computed(() => this.home().schedule);
  private readonly notes = computed(() => this.dayNotes.of(this.schedule().days[0].date));
  readonly meals = computed(() => dayMeals(this.schedule(), this.mealLog.pending(), this.notes(), this.now()));
  readonly next = computed(() => nextMeal(this.meals(), this.now()));
  readonly folded = computed(() => {
    const eaten = this.meals().filter(isEaten);
    return this.unfolded() || eaten.length <= MAX_EATEN_ROWS ? [] : eaten.slice(0, -RECENT_ROWS);
  });
  readonly visible = computed(() => this.meals().filter((meal) => !this.folded().includes(meal)));
  readonly gap = computed(() => Math.max(0, Math.round(this.home().dashboard.proteinGoal ?? 0)
    - total(this.meals().filter((meal) => !meal.skipped), 'protein')));
  readonly suggestion = computed(() => {
    const today = new Set(this.meals().map(({ dishId }) => dishId));
    const others = (this.home().snacks ?? []).filter(({ dishId }) => !today.has(dishId));
    return this.gap() ? byFit(others, this.gap())[0] : undefined;
  });
  /** The next two small dishes of the slot, e.g. shake or quark; the choice stays on the device until it is eaten. */
  readonly choices = computed(() => quickChoices(this.schedule(), this.next()));
  /** Tomorrow's preparation is due once nothing is left to eat, or late in the evening. */
  readonly preparation = computed(() => (!this.meals().length || (this.next() && this.now().getHours() < EVENING_HOUR)
    ? undefined
    : this.schedule().days[1]?.meals.find((meal) => meal.status === 'PLANNED' && meal.advancePrepNote
      && !this.notes().prepared.includes(meal.planEntryId!))));
  readonly sheetMeal = linkedSignal<{ key: string | null; ahead: ScheduledMeal | null; meals: DayMeal[] }, DayMeal | undefined>({
    source: () => ({ key: this.sheetKey(), ahead: this.sheetAhead(), meals: this.meals() }),
    computation: ({ key, ahead, meals }, previous) => {
      if (ahead) {
        return { ...ahead, key: '', skipped: false };
      }
      // A meal that was removed with its sheet stays until the sheet has left the screen
      return key === null ? undefined : meals.find((meal) => meal.key === key) ?? previous?.value;
    },
  });
  readonly sheetSlotOpen = computed(() => this.meals().some((meal) =>
    meal.mealSlot === this.sheetMeal()?.mealSlot && !isEaten(meal)));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.snackSheet.set(false));
  }

  ngOnChanges(): void {
    this.glide();
  }

  /** What to know about a meal in its line, next to the slot. */
  detail(meal: DayMeal): string {
    if (meal.skipped) {
      return 'ausgelassen';
    }
    if (isOver(meal, this.now()) && meal !== this.next()) {
      return 'noch offen';
    }
    if (meal.status === 'LEFTOVERS') {
      return 'Reste';
    }
    return this.missing(meal) || (meal.ingredientStatus === 'ON_LIST' ? 'auf der Einkaufsliste' : '');
  }

  missing(meal: DayMeal): string {
    const names = missingIngredients(meal);
    return !names.length ? '' : names.length === 1 ? `${names[0]} fehlt` : `${names.length} Zutaten fehlen`;
  }

  /** The tick is only on this device, and the server has not answered for a while. */
  isDelayed(meal: DayMeal): boolean {
    return this.mealLog.delayed() && this.mealLog.pending().some(({ id }) => id === meal.logId);
  }

  toggle(meal: DayMeal): void {
    if (!isEaten(meal)) {
      this.eat(meal);
      return;
    }
    if (this.settling()) {
      return;
    }
    const eaten = meal as DayMeal & EatenMeal;
    this.takeBack(eaten, this.reopened(meal));
    // Leftovers look like any other dish once they are eaten, and would then be booked as freshly cooked
    const canUndo = meal.planEntryId !== null || meal.mealSlot.endsWith('_SNACK');
    this.notifications.show(`${meal.dishName} zurückgenommen.`, 'success', UNDO_MS, canUndo ? {
      label: 'Rückgängig',
      run: () => {
        this.moveList();
        this.mealLog.eat(eaten);
      },
    } : undefined);
  }

  eat(meal: DayMeal): void {
    if (this.settling()) {
      return;
    }
    const button = document.activeElement;
    afterNextRender(() => {
      // Its card is gone; without a new place for the focus, screen readers start at the top of the page again
      if (!button?.isConnected) {
        this.host.querySelector<HTMLElement>(`[data-flip="${meal.key}"] .check`)?.focus({ preventScroll: true });
      }
    }, { injector: this.injector });
    this.book(meal, meal);
  }

  /** `before` takes its place again when the tick is undone; without it the meal disappears. */
  private book(meal: ScheduledMeal, before?: ScheduledMeal): void {
    const eaten: EatenMeal = {
      ...meal, status: 'COOKED', logId: meal.logId ?? newId(), eatenAt: new Date().toISOString(),
      ingredientStatus: null, missingIngredients: [],
    };
    this.moveList();
    this.mealLog.eat(eaten, meal.status === 'LEFTOVERS');
    if (!meal.quick && meal.status === 'PLANNED') {
      void this.gamification.record('COOK_DISH', String(meal.dishId), eaten.logId);
    }
    this.notifications.show(
      `${meal.dishName}: +${nutrition(meal, 'protein')}\u00a0g\u00a0Protein`, 'success', UNDO_MS,
      { label: 'Rückgängig', run: () => this.takeBack(eaten, before) },
    );
  }

  pick(dish: ScheduledMeal): void {
    this.glide();
    this.update({ picked: { ...this.notes().picked, [dish.mealSlot]: dish.planEntryId! } });
  }

  addSnack({ snack, later }: { snack: Snack; later: boolean }): void {
    const now = new Date();
    if (!later) {
      this.book(snackMeal(snack, snackSlot(this.meals(), now), newId()));
      return;
    }
    const before = this.notes();
    this.glide();
    this.update({ later: [...before.later, snackMeal(snack, laterSlot(now), newId())] });
    this.showUndo(`${snack.name} ist für später eingeplant.`, before);
  }

  prepared(meal: ScheduledMeal): void {
    const before = this.notes();
    this.moveList();
    this.update({ prepared: [...before.prepared, meal.planEntryId!] });
    this.showUndo(`${meal.dishName} ist vorbereitet.`, before);
  }

  open(meal: DayMeal): void {
    this.sheetKey.set(meal.key);
  }

  openAhead(meal: ScheduledMeal): void {
    this.sheetAhead.set(meal);
  }

  closeSheet(): void {
    this.sheetKey.set(null);
    this.sheetAhead.set(null);
  }

  setPortions(meal: DayMeal, portions: number): void {
    if (isEaten(meal)) {
      this.mealLog.setPortions(meal as DayMeal & EatenMeal, portions);
    } else {
      this.update({ portions: { ...this.notes().portions, [meal.key]: portions } });
    }
  }

  act(meal: DayMeal, action: MealAction): void {
    switch (action.type) {
      case 'pick':
        if (meal.dayOffset === 0 && meal.quick && action.meal.quick) {
          this.pick(action.meal);
        } else {
          this.eatNext(action.meal);
        }
        break;
      case 'replace':
        this.run(this.scheduleApi.replaceDish(meal.planEntryId!, action.dish.dishId),
          `${action.dish.name} steht jetzt statt ${meal.dishName} im Plan.`);
        break;
      case 'toEnd':
        this.run(this.scheduleApi.skip(meal.planEntryId!), `${meal.dishName} wurde ans Ende verschoben.`,
          (position) => this.scheduleApi.restorePosition(meal.planEntryId!, position));
        break;
      case 'shop':
        this.shopFor(meal);
        break;
      case 'skip':
        this.skip(meal);
        break;
      case 'unskip':
        this.glide();
        this.update({ skipped: this.notes().skipped.filter((key) => key !== meal.key) });
        break;
      case 'takeBack':
        this.toggle(meal);
        break;
    }
  }

  shopFor(meal: ScheduledMeal): void {
    this.run(this.scheduleApi.addMissingToShoppingList(meal.planEntryId!),
      `Fehlende Zutaten für ${meal.dishName} stehen auf der Einkaufsliste.`);
  }

  private skip(meal: DayMeal): void {
    const before = this.notes();
    this.glide();
    this.update(meal.logId
      ? { later: before.later.filter(({ logId }) => logId !== meal.logId) }
      : { skipped: [...before.skipped, meal.key] });
    this.showUndo(`${meal.dishName} heute ausgelassen.`, before);
  }

  /** The server moves the dish forward, so shopping list and coming days follow. */
  private eatNext(dish: ScheduledMeal): void {
    const { [dish.mealSlot]: _, ...picked } = this.notes().picked;
    const request = this.scheduleApi.cookNext(dish.planEntryId!).pipe(tap(() => this.update({ picked })));
    this.run(request, `${dish.dishName} ist als Nächstes dran.`,
      (position) => this.scheduleApi.restorePosition(dish.planEntryId!, position));
  }

  private takeBack(meal: EatenMeal, before?: ScheduledMeal): void {
    this.moveList();
    this.mealLog.takeBack(meal.logId, before);
  }

  /** Meals change their place, so for a moment a tap may hit another one than intended. */
  private moveList(): void {
    this.glide();
    this.settling.set(true);
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => this.settling.set(false), DOUBLE_TAP_MS);
  }

  /** How a meal that was eaten earlier looks as an open one; snacks from outside of the plan disappear. */
  private reopened(meal: DayMeal): ScheduledMeal | undefined {
    return meal.planEntryId === null
      ? this.notes().later.find(({ logId }) => logId === meal.logId)
      : { ...meal, status: 'PLANNED', logId: null, eatenAt: null };
  }

  private update(change: Partial<DayNotes>): void {
    this.dayNotes.save({ ...this.notes(), ...change });
  }

  private showUndo(message: string, before: DayNotes): void {
    this.notifications.show(message, 'success', UNDO_MS, {
      label: 'Rückgängig',
      run: () => {
        this.glide();
        this.update(before);
      },
    });
  }

  private run<T>(request: Observable<T>, message: string, undo?: (answer: T) => Observable<unknown>): void {
    const failed = () => this.notifications.show('Die Änderung konnte nicht gespeichert werden.');
    request.subscribe({
      next: (answer) => {
        this.mealLog.planChanged$.next();
        this.notifications.show(message, 'success', UNDO_MS, undo && {
          label: 'Rückgängig',
          run: () => undo(answer).subscribe({ next: () => this.mealLog.planChanged$.next(), error: failed }),
        });
      },
      error: failed,
    });
  }
}

/** `randomUUID` only exists on secure pages, so not when the app is tried out in the home network. */
function newId(): string {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}
