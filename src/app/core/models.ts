export interface MealPlan {
  id: number;
  name: string;
  dishCount: number;
  active?: boolean;
  leftoversForLunch?: boolean;
  costEur?: number | null;
}

export type MealSlot = 'BREAKFAST' | 'MORNING_SNACK' | 'LUNCH' | 'AFTERNOON_SNACK' | 'DINNER' | 'EVENING_SNACK';

/** In the order of the day. */
export const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  BREAKFAST: 'Frühstück',
  MORNING_SNACK: 'Snack vormittags',
  LUNCH: 'Mittagessen',
  AFTERNOON_SNACK: 'Snack nachmittags',
  DINNER: 'Abendessen',
  EVENING_SNACK: 'Snack abends',
};

export interface MissingIngredient {
  ingredientName: string;
  unit: string;
  missingQuantity: number;
  uncoveredQuantity: number;
}

export interface ScheduledMeal {
  nextToCook?: boolean;
  dayOffset: number;
  mealSlot: MealSlot;
  status: 'COOKED' | 'PLANNED' | 'LEFTOVERS';
  planEntryId: number | null;
  planId: number | null;
  planName: string | null;
  dishId: number;
  dishName: string;
  imageUrl: string;
  prepMinutes: number | null;
  advancePrepNote: string | null;
  portions: number;
  cooksLeftovers: boolean;
  ingredientStatus: 'AVAILABLE' | 'ON_LIST' | 'MISSING' | 'UNKNOWN' | null;
  missingIngredients: MissingIngredient[];
  /** Per portion, like `protein` (in grams). */
  calories: number;
  protein: number;
  /** What one person eats or has eaten. */
  personPortions: number;
  /** Put together rather than cooked. */
  quick: boolean;
  /** Both exist once the meal was eaten; the id takes it back or changes its portions. */
  logId: string | null;
  eatenAt: string | null;
}

export interface ScheduleDay {
  dayOffset: number;
  date: string;
  meals: ScheduledMeal[];
}

export interface Schedule {
  days: ScheduleDay[];
  shoppingWindowDays: number;
}

/** Place of a dish in its plan; sent back unchanged to undo a move. */
export interface EntryPosition {
  sortOrder: number;
  priorityOrder: number | null;
}

export interface StarterDish {
  name: string;
  imageUrl: string;
  prepMinutes: number | null;
  /** Grams per serving. */
  protein: number;
  tags: string[];
}

/** Everything the setup needs to build and change a plan on its own. */
export interface StarterKit {
  dishes: (StarterDish & { id: number })[];
  activePlanNames: string[];
  householdSize: number;
}

export interface StarterSelection {
  name: string;
  dishIds: number[];
  householdSize: number;
  likedTags: string[];
  /** Also puts the ingredients of the next days on the shopping list. */
  shoppingList: boolean;
}

export interface ReplacementSuggestion {
  dishId: number;
  name: string;
  imageUrl: string;
  prepMinutes: number | null;
  ingredientCount: number;
  missingCount: number;
  coveragePercent: number;
  /** Per portion, like `protein` (in grams). */
  calories: number;
  protein: number;
}

/** Something small to eat between meals; values per portion. */
export interface Snack {
  dishId: number;
  name: string;
  imageUrl: string;
  calories: number;
  protein: number;
}

export interface StapleItem {
  id: number;
  ingredientName: string;
  quantity: number;
  unit: string;
}

export interface CreatorSummary {
  id: number;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  reelImageUrl: string;
  reelVideoUrl: string | null;
  planCount: number;
}

export interface CreatorPlan {
  id: number;
  name: string;
  dishCount: number;
  coverImageUrl: string;
}

export interface CreatorDetail {
  coverUrl?: string;
  id: number;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  plans: CreatorPlan[];
}

export interface Dish {
  id: number;
  name: string;
  imageUrl: string;
  sortOrder: number;
  planEntryId: number;
  cooked: boolean;
  mealSlot?: MealSlot;
}

export interface DishCatalogEntry {
  id: number;
  name: string;
  imageUrl: string;
  description: string | null;
  prepMinutes: number | null;
  tags: string[];
  averageRating: number | null;
  ratingCount: number;
}

export interface PrepStep {
  id: number;
  stepOrder: number;
  text: string;
  timerSeconds: number | null;
}

export interface DishIngredientEntry {
  id: number;
  ingredientName: string;
  quantityGrams: number;
  unit: string;
}

export interface DishDetail {
  id: number;
  name: string;
  imageUrl: string;
  description: string | null;
  prepMinutes: number | null;
  servings: number;
  tags: string[];
  caloriesPerServing: number;
  proteinPerServing: number;
  carbsGrams: number | null;
  fatGrams: number | null;
  vitaminAMcg: number | null;
  vitaminCMg: number | null;
  vitaminDMcg: number | null;
  vitaminKMcg: number | null;
  vitaminB12Mcg: number | null;
  folateMcg: number | null;
  galleryImageUrls: string[];
  steps: PrepStep[];
  ingredients: DishIngredientEntry[];
  averageRating: number | null;
  ratingCount: number;
  myRating: number | null;
  favorite: boolean;
  advancePrepNote: string | null;
  costEur?: number | null;
  editable?: boolean;
}

export interface DishRatingSummary {
  averageRating: number;
  ratingCount: number;
  myRating: number;
}

export interface Ingredient {
  id: number;
  name: string;
  kcalPer100: number;
  proteinPer100: number;
  unit: string;
}

export interface NextDish {
  planEntryId: number;
  planId: number;
  dishId: number;
  name: string;
  imageUrl: string;
  averageRating: number | null;
  ratingCount: number;
}

export interface DashboardData {
  caloriesToday: number;
  calorieGoal: number | null;
  caloriePercent: number | null;
  proteinToday: number;
  proteinGoal: number | null;
  proteinPercent: number | null;
  nutritionTrackingEnabled: boolean;
  carbsToday: number;
  fatToday: number;
  vitaminAToday: number;
  vitaminCToday: number;
  vitaminDToday: number;
  vitaminKToday: number;
  vitaminB12Today: number;
  folateToday: number;
  nextDish: NextDish | null;
  cartItemCount: number;
  pantryItemCount: number;
  costTrackingEnabled?: boolean;
  cost?: CostSummary | null;
  expiringSoonCount?: number;
}

/** Everything the start screen shows, delivered by one request. */
export interface Home {
  dashboard: DashboardData;
  schedule: Schedule;
  useSoon: UseSoon;
  /** Only with nutrition tracking, like `snacks`. */
  week: WeekNutrition | null;
  snacks: Snack[] | null;
  /** Server time of this state; a cached answer may arrive after a newer one. */
  asOf: string;
}

export interface WeekNutritionDay {
  date: string;
  meals: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface WeekNutrition {
  days: WeekNutritionDay[];
  trackedDays: number;
  averageCalories: number;
  averageProtein: number;
  averageCarbs: number;
  averageFat: number;
  calorieGoal: number | null;
  proteinGoal: number | null;
}

export interface CostSummary {
  spentThisWeek: number;
  spentThisMonth: number;
  plannedCost: number | null;
  weeklyBudget: number | null;
  budgetPercent: number | null;
}

export interface Receipt {
  id?: number;
  purchasedOn: string;
  totalEur: number;
  store: string | null;
}

export interface HouseholdMember {
  email: string;
  role: 'OWNER' | 'MEMBER';
  you: boolean;
}

export interface Household {
  id: number;
  name: string;
  guest: boolean;
  authenticated: boolean;
  role: 'OWNER' | 'MEMBER' | null;
  inviteCode: string | null;
  members: HouseholdMember[];
  defaultClaimable: boolean;
}

export interface RecipeImport {
  name: string;
  description: string | null;
  imageUrl: string | null;
  servings: number | null;
  prepMinutes: number | null;
  ingredients: string[];
  steps: string[];
  tags: string[];
  sourceUrl: string;
}

export interface Profile {
  defaultPortionSize: number;
  bodyWeightKg: number | null;
  bodyHeightCm: number | null;
  nutritionTrackingEnabled: boolean;
  calorieGoal: number | null;
  /** Grams per day; null derives it from the body weight. */
  proteinGoal?: number | null;
  age: number | null;
  sex: 'MALE' | 'FEMALE' | null;
  activityLevel: number | null;
  householdSize: number;
  shoppingTripsPerWeek: number;
  /** How many days the last shopping list covered; null follows the trips per week. */
  shoppingDays?: number | null;
  costTrackingEnabled?: boolean;
  weeklyBudgetEur?: number | null;
}

export interface ShoppingListItem {
  id: number;
  ingredientName: string;
  quantity: number;
  unit: string;
  checked: boolean;
  /** Supermarket aisle used to group the list. */
  category?: string;
  /** What a completed purchase books into the pantry (whole packs for packaged goods). */
  purchaseQuantity?: number;
  /** Assumed pack size in the item's unit; 0 for loose goods. */
  packSize?: number;
}

export interface PantryItem {
  id: number;
  ingredientName: string;
  quantity: number;
  unit: string;
  purchasedAt: string;
  expiresOn?: string | null;
}

export interface UseSoonItem extends PantryItem {
  /** The upcoming plan already uses this stock up before it expires. */
  planned: boolean;
}

export interface UseSoonDish {
  id: number;
  name: string;
  imageUrl: string | null;
  prepMinutes: number | null;
  matchedIngredients: string[];
  missingCount: number;
  coveragePercent: number;
  liked: boolean;
}

export interface UseSoon {
  items: UseSoonItem[];
  dishes: UseSoonDish[];
  /** Next open plan entry a suggestion can take over (dayOffset 0 = today). */
  todayEntry: { planEntryId: number; dishId: number; dishName: string; dayOffset: number } | null;
  wastedThisMonth: number;
}

export type PantryRemovalReason = 'USED' | 'WASTED';

export interface IngredientAvailability {
  ingredientName: string;
  unit: string;
  required: number;
  /** Not in the pantry. */
  missing: number;
  /** Neither in the pantry nor on the shopping list. */
  uncovered: number;
}

export interface DishAvailability {
  servings: number;
  ingredients: IngredientAvailability[];
}

export interface PlanRecommendation {
  id: number;
  name: string;
  creatorId: number;
  creatorName: string;
  creatorHandle: string;
  dishCount: number;
  coverImageUrl: string;
}

export interface Recommendations {
  dishes: DishCatalogEntry[];
  creators: CreatorSummary[];
  plans: PlanRecommendation[];
}
