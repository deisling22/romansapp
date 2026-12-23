import { StarterDish } from '../../core/models';
import { STARTER_DISHES } from './starter-dishes';
import { Diet, Goal, buildPlan, swapDish } from './starter-plan';

const GOALS: Goal[] = ['time', 'family', 'protein'];
const DIETS: Diet[] = ['all', 'fish', 'vegetarian', 'vegan'];

describe('starter plan', () => {
  for (const diet of DIETS) {
    for (const goal of GOALS) {
      it(`offers at least a week without repeats for ${diet} / ${goal}`, () => {
        const { dishes, spare } = buildPlan(STARTER_DISHES, goal, diet);
        expect([7, 14]).toContain(dishes.length);
        expect(new Set(names(dishes)).size).toBe(dishes.length);
        expect(spare.length).toBeGreaterThan(0);
        expect(dishes.some((dish) => dish.tags.includes('dessert'))).toBeFalse();
      });
    }
  }

  it('never breaks the diet, not even with a swap', () => {
    const all = (diet: Diet) => {
      const { dishes, spare } = buildPlan(STARTER_DISHES, 'time', diet);
      return [...dishes, ...spare].map(({ tags }) => tags);
    };
    expect(all('vegan').every((tags) => tags.includes('vegan'))).toBeTrue();
    expect(all('vegetarian').every((tags) => tags.includes('vegetarisch') || tags.includes('vegan'))).toBeTrue();
    expect(all('fish').some((tags) => tags.includes('fleisch'))).toBeFalse();
    expect(all('fish').some((tags) => tags.includes('fisch'))).toBeTrue();
  });

  it('keeps what each goal promises', () => {
    const plan = (goal: Goal) => buildPlan(STARTER_DISHES, goal, 'all').dishes;
    expect(plan('time').every((dish) => dish.prepMinutes! <= 20)).toBeTrue();
    expect(plan('family').every((dish) => dish.tags.includes('familie'))).toBeTrue();
    expect(plan('protein').every((dish) => dish.protein >= 30)).toBeTrue();
  });

  it('mixes similar dishes apart', () => {
    const pool = ['Nudeln A', 'Nudeln B', 'Suppe A', 'Suppe B', 'Curry A', 'Curry B'].map((name) => dish(name));
    expect(names(buildPlan(pool, 'time', 'all').dishes))
      .toEqual(['Nudeln A', 'Suppe A', 'Curry A', 'Nudeln B', 'Suppe B', 'Curry B']);
  });

  it('puts a rejected dish at the end of the line', () => {
    const draft = { dishes: [dish('A'), dish('B')], spare: [dish('C'), dish('D')] };
    const swapped = swapDish(draft, 0);
    expect(names(swapped.dishes)).toEqual(['C', 'B']);
    expect(names(swapped.spare)).toEqual(['D', 'A']);
  });

  it('prefers a replacement whose photo is not in the plan yet', () => {
    const draft = { dishes: [dish('A'), dish('B')], spare: [{ ...dish('C'), imageUrl: '/B.webp' }, dish('D')] };
    expect(names(swapDish(draft, 0).dishes)).toEqual(['D', 'B']);
  });
});

function dish(name: string): StarterDish {
  return { name, imageUrl: `/${name}.webp`, prepMinutes: 15, protein: 20, tags: ['schnell'] };
}

function names(dishes: StarterDish[]): string[] {
  return dishes.map(({ name }) => name);
}
