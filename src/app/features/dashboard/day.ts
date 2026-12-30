import { PendingMeal } from '../../core/meal-log.service';
import { Home, MEAL_SLOT_LABELS, MealSlot, Schedule, ScheduleDay, ScheduledMeal, Snack } from '../../core/models';
import { roundUp } from '../../core/round-up';

export interface DayMeal extends ScheduledMeal {
  /** Stays the same when the meal is eaten, so its row can glide to its new place. */
  key: string;
  skipped: boolean;
}

/** Changes for today on this device; a dish that is not eaten stays next in the plan by itself. */
export interface DayNotes {
  date: string;
  /** Keys of the meals left out today. */
  skipped: string[];
  /** Snacks for later today that are not part of the plan. */
  later: ScheduledMeal[];
  /** Plan entry eaten instead of the one whose turn it is. */
  picked: Partial<Record<MealSlot, number>>;
  /** Portions of open meals, by key. */
  portions: Record<string, number>;
  /** Plan entries of tomorrow that are prepared. */
  prepared: number[];
}

const SLOTS = Object.keys(MEAL_SLOT_LABELS) as MealSlot[];

/** Hour until which a meal can be the next one; later it stays open without holding up the day. */
const SLOT_ENDS: Record<MealSlot, number> = {
  BREAKFAST: 10.5, MORNING_SNACK: 12, LUNCH: 15, AFTERNOON_SNACK: 18, DINNER: 22, EVENING_SNACK: 24,
};

export const emptyNotes = (date: string): DayNotes =>
  ({ date, skipped: [], later: [], picked: {}, portions: {}, prepared: [] });

export function isoDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function dayLabel(day: ScheduleDay): string {
  const names = ['Heute', 'Morgen', 'Übermorgen'];
  return names[day.dayOffset]
    ?? new Intl.DateTimeFormat('de-DE', { weekday: 'long' }).format(new Date(`${day.date}T12:00`));
}

/** Names of the ingredients that are neither at home nor on the shopping list. */
export function missingIngredients(meal: ScheduledMeal): string[] {
  return meal.missingIngredients
    .filter((ingredient) => ingredient.uncoveredQuantity > 0)
    .map((ingredient) => ingredient.ingredientName);
}

export const isEaten = (meal: ScheduledMeal): boolean => meal.status === 'COOKED';

/** Rounded per meal, so the figures on the screen always add up. */
export const nutrition = (meal: ScheduledMeal, key: 'calories' | 'protein'): number =>
  roundUp(meal[key] * meal.personPortions);

export const total = (meals: ScheduledMeal[], key: 'calories' | 'protein'): number =>
  meals.reduce((sum, meal) => sum + nutrition(meal, key), 0);

/** Today as it looks with everything the server does not know (yet). */
export function dayMeals(
  schedule: Schedule, pending: readonly PendingMeal[], notes: DayNotes, now = new Date(),
): DayMeal[] {
  let meals = [...schedule.days[0].meals];
  meals.push(...notes.later.filter((snack) => !meals.some(({ logId }) => logId === snack.logId)));
  for (const entry of pending) {
    meals = withPending(meals, entry, isoDate(now));
  }
  meals = meals.map((meal) => alternatives(schedule, meal)
    .find(({ planEntryId }) => planEntryId === notes.picked[meal.mealSlot]) ?? meal);
  const place = (meal: ScheduledMeal) => SLOTS.indexOf(meal.mealSlot) * 2 + (isEaten(meal) ? 0 : 1);
  const keys = new Map<string, number>();
  return meals
    .sort((first, second) => place(first) - place(second)
      || (first.eatenAt ?? '').localeCompare(second.eatenAt ?? ''))
    .map((meal) => {
      const base = keyOf(meal);
      const count = keys.get(base) ?? 0;
      keys.set(base, count + 1);
      const key = count ? `${base}-${count}` : base;
      return {
        ...meal,
        key,
        dayOffset: 0,
        skipped: !isEaten(meal) && notes.skipped.includes(key),
        personPortions: isEaten(meal) ? meal.personPortions : notes.portions[key] ?? meal.personPortions,
      };
    });
}

/** A meal that was forgotten does not hold up the day; at the end of the day the last open one counts. */
export function nextMeal(meals: DayMeal[], now: Date): DayMeal | undefined {
  const open = meals.filter((meal) => !isEaten(meal) && !meal.skipped);
  return open.find((meal) => !isOver(meal, now)) ?? open.at(-1);
}

export function isOver(meal: ScheduledMeal, now: Date): boolean {
  return SLOT_ENDS[meal.mealSlot] <= now.getHours() + now.getMinutes() / 60;
}

/** Everything the plan offers for the slot of an open meal, each dish once and in the order of the plan. */
export function alternatives(schedule: Schedule, meal: ScheduledMeal): ScheduledMeal[] {
  if (meal.status !== 'PLANNED' || meal.planEntryId === null) {
    return [];
  }
  const entries = new Map<number, ScheduledMeal>();
  for (const candidate of schedule.days.flatMap((day) => day.meals)) {
    if (candidate.status === 'PLANNED' && candidate.mealSlot === meal.mealSlot && candidate.planEntryId !== null
      && !entries.has(candidate.planEntryId)) {
      entries.set(candidate.planEntryId, candidate);
    }
  }
  return [...entries.values()];
}

/** The next two small dishes of a slot, e.g. shake or quark; the current one is always among them. */
export function quickChoices(schedule: Schedule, meal: ScheduledMeal | undefined): ScheduledMeal[] {
  if (!meal?.quick) {
    return [];
  }
  const nearest = alternatives(schedule, meal).filter(({ quick }) => quick).slice(0, 2);
  // Taken back after it was eaten, a dish may not be due again within the days the server has sent
  const choices = nearest.some(({ planEntryId }) => planEntryId === meal.planEntryId)
    ? nearest
    : [meal, ...nearest.slice(0, 1)];
  return choices.length > 1 ? choices : [];
}

/** Where a snack belongs in the day: at this time, but before a main meal that is still to come. */
export function snackSlot(meals: DayMeal[], now: Date): MealSlot {
  const hour = now.getHours() + now.getMinutes() / 60;
  const ahead = (slot: MealSlot) => meals.some((meal) =>
    meal.mealSlot === slot && !isEaten(meal) && !meal.skipped && !isOver(meal, now));
  if (hour < 11.5 || ahead('LUNCH')) {
    return 'MORNING_SNACK';
  }
  return hour < 17.5 || ahead('DINNER') ? 'AFTERNOON_SNACK' : 'EVENING_SNACK';
}

/** The next free moment for a snack that is only planned. */
export const laterSlot = (now: Date): MealSlot =>
  now.getHours() + now.getMinutes() / 60 < 15.5 ? 'AFTERNOON_SNACK' : 'EVENING_SNACK';

/** What fills the gap in the protein goal comes first; without a gap the usual order stays. */
export function byFit(snacks: Snack[], gap: number): Snack[] {
  const distance = ({ protein }: Snack) => Math.abs(protein - gap) + (protein < gap ? 5 : 0);
  return gap ? [...snacks].sort((first, second) => distance(first) - distance(second)) : snacks;
}

export function snackMeal(snack: Snack, mealSlot: MealSlot, logId: string): ScheduledMeal {
  return {
    dayOffset: 0, mealSlot, status: 'PLANNED', planEntryId: null, planId: null, planName: null,
    dishId: snack.dishId, dishName: snack.name, imageUrl: snack.imageUrl, prepMinutes: null, advancePrepNote: null,
    portions: 1, cooksLeftovers: false, ingredientStatus: null, missingIngredients: [],
    calories: snack.calories, protein: snack.protein, personPortions: 1, quick: true, logId, eatenAt: null,
  };
}

/**
 * An older answer already contains the plan of today: enough to start the day while the server wakes up.
 * Null if it is too old.
 */
export function carryOver(home: Home, now = new Date()): Home | null {
  const today = isoDate(now);
  // Its own date may differ from ours while travelling, because the server counts the days at home
  if (isoDate(new Date(home.asOf)) === today) {
    return home;
  }
  const offset = home.schedule.days.findIndex((day) => day.date === today);
  if (offset <= 0) {
    return offset ? null : home;
  }
  const days = home.schedule.days.slice(offset);
  const next = days[0].meals.find((meal) => meal.status === 'PLANNED');
  const { dashboard } = home;
  return {
    ...home,
    week: null,
    schedule: {
      ...home.schedule,
      days: days.map((day, dayOffset) => ({
        ...day,
        dayOffset,
        meals: day.meals.map((meal) => ({ ...meal, dayOffset, nextToCook: meal === next })),
      })),
    },
    dashboard: {
      ...dashboard,
      caloriesToday: 0, caloriePercent: dashboard.calorieGoal ? 0 : null,
      proteinToday: 0, proteinPercent: dashboard.proteinGoal ? 0 : null,
      carbsToday: 0, fatToday: 0, vitaminAToday: 0, vitaminCToday: 0, vitaminDToday: 0, vitaminKToday: 0,
      vitaminB12Today: 0, folateToday: 0,
    },
  };
}

function withPending(meals: ScheduledMeal[], { id, request, meal }: PendingMeal, today: string): ScheduledMeal[] {
  const known = meals.findIndex(({ logId }) => logId === id);
  const replace = (index: number) => meals.flatMap((other, position) =>
    position !== index ? [other] : meal ? [meal] : []);
  if (!request || !meal) {
    return known < 0 ? meals : replace(known);
  }
  // Eaten yesterday, but not sent yet
  if (isoDate(new Date(request.eatenAt)) < today) {
    return meals;
  }
  if (known >= 0) {
    return replace(known);
  }
  const extra = meal.planEntryId === null && !request.leftovers;
  const place = extra ? -1 : meals.findIndex((other) => other.mealSlot === meal.mealSlot && !isEaten(other) && !other.logId);
  return place < 0 ? [...meals, meal] : replace(place);
}

function keyOf(meal: ScheduledMeal): string {
  if (meal.planEntryId !== null) {
    return `entry-${meal.planEntryId}`;
  }
  return meal.mealSlot.endsWith('_SNACK') && meal.logId ? meal.logId : `${meal.mealSlot}-${meal.dishId}`;
}
