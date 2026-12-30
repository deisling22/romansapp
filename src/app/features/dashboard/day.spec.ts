import { PendingMeal } from '../../core/meal-log.service';
import { Home, MealSlot, Schedule, ScheduledMeal, Snack } from '../../core/models';
import {
  DayNotes, byFit, carryOver, dayMeals, emptyNotes, laterSlot, nextMeal, quickChoices, snackMeal, snackSlot, total,
} from './day';

const TODAY = '2026-03-10';

function meal(mealSlot: MealSlot, dishName: string, values: Partial<ScheduledMeal> = {}): ScheduledMeal {
  return {
    dayOffset: 0, mealSlot, status: 'PLANNED', planEntryId: dishName.length * 100, planId: 1, planName: 'Sport',
    dishId: dishName.length, dishName, imageUrl: '', prepMinutes: null, advancePrepNote: null, portions: 1,
    cooksLeftovers: false, ingredientStatus: 'AVAILABLE', missingIngredients: [], calories: 300, protein: 30.2,
    personPortions: 1, quick: false, logId: null, eatenAt: null, ...values,
  };
}

const oats = meal('BREAKFAST', 'Overnight Oats');
const shake = meal('LUNCH', 'Shake', { quick: true });
const curd = meal('LUNCH', 'Quark mit Obst', { quick: true });
const chicken = meal('DINNER', 'Hähnchen mit Reis');
const salmon = meal('DINNER', 'Lachs');

const schedule: Schedule = {
  shoppingWindowDays: 4,
  days: [
    { dayOffset: 0, date: TODAY, meals: [oats, shake, chicken] },
    { dayOffset: 1, date: '2026-03-11', meals: [oats, curd, salmon].map((entry) => ({ ...entry, dayOffset: 1 })) },
  ],
};

const at = (time: string) => new Date(`${TODAY}T${time}`);
const eaten = (entry: ScheduledMeal, time: string, values: Partial<ScheduledMeal> = {}): ScheduledMeal =>
  ({ ...entry, status: 'COOKED', logId: `log-${entry.dishName}`, eatenAt: at(time).toISOString(), ...values });
const tick = (entry: ScheduledMeal, leftovers = false): PendingMeal => ({
  id: entry.logId!, meal: entry,
  request: { mealSlot: entry.mealSlot, portions: entry.personPortions, eatenAt: entry.eatenAt!, leftovers },
});
const today = (pending: PendingMeal[] = [], notes: Partial<DayNotes> = {}, plan = schedule) =>
  dayMeals(plan, pending, { ...emptyNotes(TODAY), ...notes }, at('12:00'));
const names = (meals: ScheduledMeal[]) =>
  meals.map((entry) => `${entry.status === 'COOKED' ? '✓ ' : ''}${entry.dishName}`);
const snack = (name: string, protein: number): Snack => ({ dishId: protein, name, imageUrl: '', calories: 100, protein });

describe('Day of somebody who tracks', () => {
  it('shows ticks the server does not know yet, in the same row as before', () => {
    const banana = eaten(snackMeal(snack('Banane', 1), 'MORNING_SNACK', 'log-Banane'), '10:00');

    const meals = today([tick(eaten(chicken, '18:30')), tick(banana), tick(eaten(oats, '07:30'))]);

    expect(names(meals)).toEqual(['✓ Overnight Oats', '✓ Banane', 'Shake', '✓ Hähnchen mit Reis']);
    expect(meals.map(({ key }) => key)).toEqual([oats, banana, shake, chicken]
      .map((entry) => (entry.planEntryId ? `entry-${entry.planEntryId}` : entry.logId!)));
    expect(total(meals, 'protein')).withContext('rounded up per meal like on the dish page').toBe(31 + 1 + 31 + 31);
  });

  it('leaves out ticks of another day', () => {
    const late = { ...eaten(chicken, '18:30'), eatenAt: new Date('2026-03-09T20:00').toISOString() };
    expect(names(today([tick(late)]))).toEqual(['Overnight Oats', 'Shake', 'Hähnchen mit Reis']);
  });

  it('opens a meal again, but removes a snack, when the tick is taken back', () => {
    const banana = eaten(snackMeal(snack('Banane', 1), 'MORNING_SNACK', 'log-Banane'), '10:00');
    const answered: Schedule = {
      ...schedule, days: [{ dayOffset: 0, date: TODAY, meals: [eaten(oats, '07:30'), banana, shake, chicken] }],
    };

    const meals = today([{ id: 'log-Overnight Oats', meal: oats }, { id: 'log-Banane' }], {}, answered);

    expect(names(meals)).toEqual(['Overnight Oats', 'Shake', 'Hähnchen mit Reis']);
  });

  it('puts the chosen dish of a later day into today’s slot', () => {
    const picked = { LUNCH: curd.planEntryId! };
    expect(names(today([], { picked }))).toEqual(['Overnight Oats', 'Quark mit Obst', 'Hähnchen mit Reis']);

    const answered: Schedule = {
      ...schedule, days: [{ dayOffset: 0, date: TODAY, meals: [oats, eaten(shake, '12:00'), chicken] }, schedule.days[1]],
    };
    expect(names(today([{ id: 'log-Shake', meal: shake }], { picked }, answered)))
      .withContext('also right after the tick was taken back').toEqual(['Overnight Oats', 'Quark mit Obst', 'Hähnchen mit Reis']);
  });

  it('offers two small dishes of a slot and always keeps the current one', () => {
    const skyr = meal('LUNCH', 'Skyr mit Nüssen', { quick: true });
    expect(names(quickChoices(schedule, shake))).toEqual(['Shake', 'Quark mit Obst']);
    expect(names(quickChoices(schedule, curd))).withContext('the order does not change').toEqual(['Shake', 'Quark mit Obst']);
    expect(names(quickChoices(schedule, skyr))).withContext('not due within a week').toEqual(['Skyr mit Nüssen', 'Shake']);
    expect(quickChoices(schedule, chicken)).toEqual([]);
    expect(quickChoices({ ...schedule, days: [schedule.days[0]] }, shake)).toEqual([]);
  });

  it('replaces leftovers that were eaten instead of adding them', () => {
    const leftovers = meal('LUNCH', 'Eintopf', { status: 'LEFTOVERS', planEntryId: null });
    const plan: Schedule = { ...schedule, days: [{ dayOffset: 0, date: TODAY, meals: [oats, leftovers, chicken] }] };

    const meals = today([tick(eaten(leftovers, '12:30'), true)], {}, plan);

    expect(names(meals)).toEqual(['Overnight Oats', '✓ Eintopf', 'Hähnchen mit Reis']);
    expect(meals[1].key).toBe(today([], {}, plan)[1].key);
  });

  it('is not held up by forgotten or skipped meals', () => {
    const skipped = today([], { skipped: [`entry-${shake.planEntryId}`] });
    expect(nextMeal(today(), at('08:00'))?.dishName).toBe('Overnight Oats');
    expect(nextMeal(today(), at('12:00'))?.dishName).toBe('Shake');
    expect(nextMeal(skipped, at('12:00'))?.dishName).toBe('Hähnchen mit Reis');
    expect(nextMeal(today(), at('23:30'))?.dishName).withContext('the last open meal counts at night').toBe('Hähnchen mit Reis');
    expect(nextMeal(today([oats, shake, chicken].map((entry) => tick(eaten(entry, '08:00')))), at('09:00'))).toBeUndefined();
  });

  it('sorts a snack in front of the main meal that is still to come', () => {
    const afterLunch = today([tick(eaten(shake, '12:10'))]);
    const afterDinner = today([tick(eaten(shake, '12:10')), tick(eaten(chicken, '18:00'))]);
    expect(snackSlot(today(), at('09:30'))).toBe('MORNING_SNACK');
    expect(snackSlot(today(), at('13:30'))).toBe('MORNING_SNACK');
    expect(snackSlot(afterLunch, at('13:30'))).toBe('AFTERNOON_SNACK');
    expect(snackSlot(afterLunch, at('19:00'))).toBe('AFTERNOON_SNACK');
    expect(snackSlot(afterDinner, at('19:00'))).toBe('EVENING_SNACK');
    expect([at('09:00'), at('16:00')].map(laterSlot)).toEqual(['AFTERNOON_SNACK', 'EVENING_SNACK']);
  });

  it('offers what fills the gap first', () => {
    const snacks = [snack('Banane', 1), snack('Shake', 33), snack('Quark', 31), snack('Riegel', 20)];
    expect(byFit(snacks, 30).map(({ name }) => name)).toEqual(['Quark', 'Shake', 'Riegel', 'Banane']);
    expect(byFit(snacks, 0)).toBe(snacks);
  });

  it('starts the next morning from yesterday’s answer', () => {
    const home = {
      asOf: at('21:00').toISOString(), schedule, week: {}, dashboard: { proteinToday: 120, proteinGoal: 160, caloriesToday: 1800, calorieGoal: null },
    } as unknown as Home;

    const next = carryOver(home, new Date('2026-03-11T07:00'))!;

    expect(next.schedule.days.map(({ dayOffset, date }) => [dayOffset, date])).toEqual([[0, '2026-03-11']]);
    expect(next.schedule.days[0].meals.map(({ dishName, dayOffset, nextToCook }) => [dishName, dayOffset, nextToCook]))
      .toEqual([['Overnight Oats', 0, true], ['Quark mit Obst', 0, false], ['Lachs', 0, false]]);
    expect(next.dashboard).toEqual(jasmine.objectContaining({ proteinToday: 0, proteinPercent: 0, caloriePercent: null }));
    expect(carryOver(home, at('23:00'))).toBe(home);
    expect(carryOver(home, new Date('2026-03-20T07:00'))).toBeNull();
    const abroad = { ...home, asOf: new Date('2026-03-11T00:30').toISOString() };
    expect(carryOver(abroad, new Date('2026-03-11T00:31')))
      .withContext('it is still yesterday where the server counts the days').toBe(abroad);
  });
});
