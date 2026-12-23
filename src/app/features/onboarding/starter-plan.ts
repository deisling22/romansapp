import { toAbsoluteImageUrl } from '../../core/image-url';
import { StarterDish } from '../../core/models';

export type Goal = 'time' | 'family' | 'protein';
export type Diet = 'all' | 'fish' | 'vegetarian' | 'vegan';

export interface DraftPlan {
  dishes: StarterDish[];
  /** Matching dishes to swap in, best first. */
  spare: StarterDish[];
}

const WEEK = 7;
/** Below this a second week would leave too little to swap. */
const MIN_POOL_FOR_TWO_WEEKS = 20;
const QUICK_MINUTES = 20;
const RELAXED_MINUTES = 30;
const PROTEIN_GRAMS = 30;

/** What makes two dishes feel alike, first match wins. */
const KINDS = [
  /suppe|eintopf|chili|gulasch/i,
  /curry/i,
  /wrap|burrito|toast|sandwich|semmel|pizza/i,
  /nudel|pasta|spaghetti|tagliatelle|tortellini|spätzle|lasagne|bolognese|gnocchi|maultaschen/i,
  /reis/i,
  /salat|bowl|couscous/i,
  /lachs|fisch/i,
  /kartoffel|puffer|kuchen/i,
  /hähnchen|pute/i,
  /steak|rind|hack|schnitzel/i,
];

/** Their photo shows exactly what is cooked, so one of them makes the first impression. */
const OPENERS = new Set([
  'Spaghetti Bolognese', 'Pasta mit Tomaten', 'Tomaten-Mozzarella-Couscous', 'Taboulé-Salat mit Halloumi',
  'Spaghetti mit Räucherlachs und Garnelen', 'Kichererbsen-Bowl mit Avocado', 'Linsen-Bolognese',
]);

/** The best dishes for the goal, mixed so that no two days in a row feel alike. */
export function buildPlan(pool: StarterDish[], goal: Goal, diet: Diet): DraftPlan {
  const ranked = pool
    .filter((dish) => fitsDiet(dish, diet) && !dish.tags.includes('dessert'))
    .sort((a, b) => effort(a, goal) - effort(b, goal));
  const opener = ranked.findIndex((dish) => OPENERS.has(dish.name) && effort(dish, goal) === effort(ranked[0], goal));
  ranked.unshift(...ranked.splice(Math.max(0, opener), 1));
  const size = ranked.length < MIN_POOL_FOR_TWO_WEEKS ? WEEK : 2 * WEEK;
  const mixed = mix(ranked);
  return { dishes: mixed.slice(0, size), spare: mixed.slice(size) };
}

/** The rejected dish goes to the end of the line, so it only returns when nothing else is left. */
export function swapDish({ dishes, spare }: DraftPlan, index: number): DraftPlan {
  const photos = new Set(dishes.map(photo));
  const next = Math.max(0, spare.findIndex((dish) => !photos.has(photo(dish))));
  return {
    dishes: dishes.map((dish, position) => (position === index ? spare[next] : dish)),
    spare: [...spare.filter((_, position) => position !== next), dishes[index]],
  };
}

function fitsDiet({ tags }: StarterDish, diet: Diet): boolean {
  const meatless = tags.includes('vegetarisch') || tags.includes('vegan');
  switch (diet) {
    case 'all': return true;
    case 'fish': return meatless || (tags.includes('fisch') && !tags.includes('fleisch'));
    case 'vegetarian': return meatless;
    case 'vegan': return tags.includes('vegan');
  }
}

/** How far a dish is from the goal; dishes that reach it are equal and keep their order. */
function effort({ prepMinutes, protein, tags }: StarterDish, goal: Goal): number {
  const longerThan = (minutes: number) => Math.max(0, (prepMinutes ?? 60) - minutes);
  switch (goal) {
    case 'time': return longerThan(QUICK_MINUTES);
    case 'family': return (tags.includes('familie') ? 0 : 100) + longerThan(RELAXED_MINUTES);
    case 'protein': return Math.max(0, PROTEIN_GRAMS - protein) * 10 + longerThan(RELAXED_MINUTES);
  }
}

function mix(ranked: StarterDish[]): StarterDish[] {
  const open = [...ranked];
  const mixed: StarterDish[] = [];
  while (open.length) {
    const lastKinds = mixed.slice(-2).map(kind);
    const lastPhotos = mixed.slice(1 - WEEK).map(photo);
    const next = open.findIndex((dish) => !lastKinds.includes(kind(dish)) && !lastPhotos.includes(photo(dish)));
    mixed.push(...open.splice(Math.max(0, next), 1));
  }
  return mixed;
}

function kind(dish: StarterDish): number | string {
  const index = KINDS.findIndex((pattern) => pattern.test(dish.name));
  return index < 0 ? dish.name : index;
}

function photo(dish: StarterDish): string {
  return toAbsoluteImageUrl(dish.imageUrl, dish.name);
}
