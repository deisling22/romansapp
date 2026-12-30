package de.roman.speiseplan.schedule;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishIngredient;
import de.roman.speiseplan.dish.DishIngredientRepository;
import de.roman.speiseplan.dish.DishNutritionCalculator;
import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.ingredient.IngredientMatcher;
import de.roman.speiseplan.pantry.PantryItemRepository;
import de.roman.speiseplan.plan.MealPlan;
import de.roman.speiseplan.plan.MealSlot;
import de.roman.speiseplan.plan.PlanEntry;
import de.roman.speiseplan.plan.PlanEntryRepository;
import de.roman.speiseplan.plan.PortionCalculator;
import de.roman.speiseplan.profile.ProfileDto;
import de.roman.speiseplan.profile.ProfileService;
import de.roman.speiseplan.recommendation.ContentTagResolver;
import de.roman.speiseplan.recommendation.TasteService;
import de.roman.speiseplan.schedule.ScheduleDtos.EntryPositionDto;
import de.roman.speiseplan.schedule.ScheduleDtos.ReplacementSuggestionDto;
import de.roman.speiseplan.schedule.ScheduleService.IngredientNeed;
import de.roman.speiseplan.schedule.ScheduleService.MealStatus;
import de.roman.speiseplan.schedule.ScheduleService.Schedule;
import de.roman.speiseplan.schedule.ScheduleService.ScheduledMeal;
import de.roman.speiseplan.shopping.CreateShoppingListItemRequest;
import de.roman.speiseplan.shopping.ShoppingListItemDto;
import de.roman.speiseplan.shopping.ShoppingListService;
import de.roman.speiseplan.shopping.StapleItem;
import de.roman.speiseplan.shopping.StapleItemRepository;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PlanEntryActionService {
    private static final int MAX_SUGGESTIONS = 12;
    /** Share of the protein a replacement should keep for people who track it. */
    private static final double KEPT_PROTEIN = 0.8;

    private final PlanEntryRepository planEntryRepository;
    private final DishRepository dishRepository;
    private final DishIngredientRepository dishIngredientRepository;
    private final PantryItemRepository pantryItemRepository;
    private final StapleItemRepository stapleItemRepository;
    private final ShoppingListService shoppingListService;
    private final ScheduleService scheduleService;
    private final ProfileService profileService;
    private final TasteService tasteService;

    public PlanEntryActionService(
            PlanEntryRepository planEntryRepository,
            DishRepository dishRepository,
            DishIngredientRepository dishIngredientRepository,
            PantryItemRepository pantryItemRepository,
            StapleItemRepository stapleItemRepository,
            ShoppingListService shoppingListService,
            ScheduleService scheduleService,
            ProfileService profileService,
            TasteService tasteService) {
        this.planEntryRepository = planEntryRepository;
        this.dishRepository = dishRepository;
        this.dishIngredientRepository = dishIngredientRepository;
        this.pantryItemRepository = pantryItemRepository;
        this.stapleItemRepository = stapleItemRepository;
        this.shoppingListService = shoppingListService;
        this.scheduleService = scheduleService;
        this.profileService = profileService;
        this.tasteService = tasteService;
    }

    /** Swaps the dishes, so positions, cooked state and meal slots stay where they are. */
    @Transactional
    public void swap(Long entryId, Long otherEntryId) {
        if (entryId.equals(otherEntryId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ein Gericht kann nicht mit sich selbst getauscht werden.");
        }
        PlanEntry entry = requireOwnEntry(entryId);
        PlanEntry other = requireOwnEntry(otherEntryId);
        Dish dish = entry.getDish();
        entry.setDish(other.getDish());
        other.setDish(dish);
    }

    /** Moves the dish to the end of the rotation and returns the position that undoes the move. */
    @Transactional
    public EntryPositionDto skip(Long entryId) {
        PlanEntry entry = requireOwnEntry(entryId);
        EntryPositionDto previous = new EntryPositionDto(entry.getSortOrder(), entry.getPriorityOrder());
        List<PlanEntry> others = planEntryRepository
                .findByPlanIdAndMealSlot(entry.getPlan().getId(), entry.getMealSlot()).stream()
                .filter(other -> !other.getId().equals(entryId))
                .toList();
        // The last open dish always comes first, so it only moves back when a new round starts
        if (!entry.isCooked() && !others.isEmpty() && others.stream().allMatch(PlanEntry::isCooked)) {
            others.forEach(PlanEntry::resetCooked);
            previous = new EntryPositionDto(entry.getSortOrder(), firstPriority());
        }
        entry.setPriorityOrder(null);
        int lastSortOrder = planEntryRepository.findTopByPlanIdOrderBySortOrderDesc(entry.getPlan().getId())
                .map(PlanEntry::getSortOrder)
                .orElse(entry.getSortOrder());
        if (entry.getSortOrder() != lastSortOrder) {
            entry.setSortOrder(lastSortOrder + 1);
        }
        return previous;
    }

    /** Puts the dish in front of everything else in its meal slot. */
    @Transactional
    public EntryPositionDto cookNext(Long entryId) {
        PlanEntry entry = requireOwnEntry(entryId);
        EntryPositionDto previous = new EntryPositionDto(entry.getSortOrder(), entry.getPriorityOrder());
        entry.setPriorityOrder(firstPriority());
        return previous;
    }

    @Transactional
    public void restorePosition(Long entryId, EntryPositionDto position) {
        PlanEntry entry = requireOwnEntry(entryId);
        entry.setSortOrder(position.sortOrder());
        entry.setPriorityOrder(position.priorityOrder());
    }

    private int firstPriority() {
        return planEntryRepository.findByPriorityOrderIsNotNull().stream()
                .mapToInt(PlanEntry::getPriorityOrder)
                .min()
                .orElse(1) - 1;
    }

    @Transactional
    public void replaceDish(Long entryId, Long dishId) {
        PlanEntry entry = requireOwnEntry(entryId);
        Dish dish = dishRepository.findById(dishId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Gericht wurde nicht gefunden."));
        entry.setDish(dish);
    }

    @Transactional
    public void setMealSlot(Long entryId, MealSlot mealSlot) {
        requireOwnEntry(entryId).setMealSlot(mealSlot);
    }

    /** Dishes already in an active plan are reachable via swap, so suggestions come from the rest of the catalog. */
    @Transactional(readOnly = true)
    public List<ReplacementSuggestionDto> replacementSuggestions(Long entryId) {
        PlanEntry entry = requireOwnEntry(entryId);
        ProfileDto profile = profileService.getProfile();
        double portions = PortionCalculator.mealPortions(profile, entry.getPlan(), entry.getMealSlot());
        List<Dish> catalog = dishRepository.search(null, null);
        List<MealPlan> activePlans = scheduleService.activePlans();
        // Copied plans bring the same dish several times, so names decide
        Set<String> names = new HashSet<>(Set.of(nameKey(entry.getDish())));
        if (!activePlans.isEmpty()) {
            planEntryRepository.findByPlanIdInOrderBySortOrderAsc(activePlans.stream().map(MealPlan::getId).toList())
                    .forEach(planEntry -> names.add(nameKey(planEntry.getDish())));
        }
        List<Dish> candidates = catalog.stream()
                .filter(tasteService.suggestible())
                // A snack is replaced by a snack, breakfast by breakfast
                .filter(dish -> ContentTagResolver.usualSlot(dish) == ContentTagResolver.usualSlot(entry.getDish()))
                .filter(dish -> names.add(nameKey(dish)))
                .toList();
        if (candidates.isEmpty()) {
            return List.of();
        }
        Map<Long, List<DishIngredient>> ingredientsByDish = dishIngredientRepository
                .findByDishIdIn(Stream.concat(Stream.of(entry.getDish()), candidates.stream()).map(Dish::getId).toList())
                .stream()
                .collect(Collectors.groupingBy(ingredient -> ingredient.getDish().getId()));
        Map<String, Double> pantry = ScheduleService.pantryStock(pantryItemRepository.findAll());
        double wantedProtein = profile.nutritionTrackingEnabled()
                ? KEPT_PROTEIN * DishNutritionCalculator.proteinPerServing(
                        entry.getDish(), ingredientsByDish.getOrDefault(entry.getDish().getId(), List.of()))
                : 0;

        return candidates.stream()
                .map(dish -> {
                    List<DishIngredient> ingredients = ingredientsByDish.getOrDefault(dish.getId(), List.of());
                    double factor = PortionCalculator.ingredientFactor(dish, portions);
                    int missing = ScheduleService.missingCount(ingredients, factor, pantry);
                    int coverage = ingredients.isEmpty()
                            ? 0
                            : (int) Math.round(100.0 * (ingredients.size() - missing) / ingredients.size());
                    return new ReplacementSuggestionDto(
                            dish.getId(), dish.getName(), dish.getImageUrl(), dish.getPrepMinutes(),
                            ingredients.size(), missing, coverage,
                            DishNutritionCalculator.caloriesPerServing(dish, ingredients),
                            DishNutritionCalculator.proteinPerServing(dish, ingredients));
                })
                .sorted(Comparator
                        .comparing((ReplacementSuggestionDto suggestion) -> suggestion.ingredientCount() == 0)
                        .thenComparing(suggestion -> suggestion.protein() < wantedProtein)
                        .thenComparing(ReplacementSuggestionDto::coveragePercent, Comparator.reverseOrder())
                        .thenComparing(ReplacementSuggestionDto::missingCount)
                        .thenComparing(ReplacementSuggestionDto::name, String.CASE_INSENSITIVE_ORDER))
                .limit(MAX_SUGGESTIONS)
                .toList();
    }

    private static String nameKey(Dish dish) {
        return dish.getName().trim().toLowerCase();
    }

    @Transactional
    public List<ShoppingListItemDto> addMissingToShoppingList(Long entryId) {
        requireOwnEntry(entryId);
        Schedule schedule = scheduleService.compute(ScheduleService.MAX_DAYS);
        ScheduledMeal meal = schedule.meals().stream()
                .filter(candidate -> candidate.status() == MealStatus.PLANNED && entryId.equals(candidate.planEntryId()))
                .findFirst()
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Das Gericht steht nicht in den nächsten Tagen an."));
        Map<String, Uncovered> uncovered = new LinkedHashMap<>();
        collect(uncovered, meal.needs());
        return addToShoppingList(uncovered);
    }

    /** Covers every planned meal of the shopping window plus the staple items; an explicit window is remembered. */
    @Transactional
    public List<ShoppingListItemDto> generateUpcomingShoppingList(Integer requestedDays) {
        if (requestedDays != null) {
            profileService.rememberShoppingDays(requestedDays);
        }
        int days = profileService.getProfile().shoppingDays();
        Schedule schedule = scheduleService.compute(days);
        Map<String, Uncovered> uncovered = new LinkedHashMap<>();
        for (ScheduledMeal meal : schedule.meals()) {
            if (meal.status() == MealStatus.PLANNED) {
                collect(uncovered, meal.needs());
            }
        }
        for (StapleItem staple : stapleItemRepository.findAllByOrderByIngredientNameAsc()) {
            String key = IngredientMatcher.key(staple.getIngredientName(), staple.getUnit());
            double available = (Math.max(0, schedule.pantryLeft().getOrDefault(key, 0.0))
                            + Math.max(0, schedule.listLeft().getOrDefault(key, 0.0)))
                    / IngredientMatcher.baseFactor(staple.getIngredientName(), staple.getUnit());
            double missing = staple.getQuantity() - available;
            if (missing >= ScheduleService.EPSILON) {
                uncovered.computeIfAbsent(key, ignored -> new Uncovered(staple.getIngredientName(), staple.getUnit()))
                        .quantity += missing;
            }
        }
        return addToShoppingList(uncovered);
    }

    List<ShoppingListItemDto> addToShoppingList(Map<String, Uncovered> uncovered) {
        List<CreateShoppingListItemRequest> additions = uncovered.values().stream()
                .map(item -> {
                    // Scaled recipes yield e.g. 0.25 onions; shops only sell whole pieces.
                    double quantity = IngredientMatcher.isCountUnit(item.unit)
                            ? Math.ceil(item.quantity - ScheduleService.EPSILON)
                            : item.quantity;
                    return new CreateShoppingListItemRequest(item.name, quantity, item.unit);
                })
                .toList();
        shoppingListService.addItems(additions);
        return shoppingListService.getAllItems();
    }

    static void collect(Map<String, Uncovered> target, List<IngredientNeed> needs) {
        for (IngredientNeed need : needs) {
            if (need.uncovered() > 0) {
                // Keyed by name and unit so each recipe unit keeps its own, readable quantity
                target.computeIfAbsent(
                                need.key() + "|" + need.unit(),
                                ignored -> new Uncovered(need.ingredientName(), need.unit()))
                        .quantity += need.uncovered();
            }
        }
    }

    private PlanEntry requireOwnEntry(Long entryId) {
        return planEntryRepository.findById(entryId)
                .filter(entry -> entry.getPlan().getCreator() == null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Plan-Eintrag wurde nicht gefunden."));
    }

    static final class Uncovered {
        private final String name;
        private final String unit;
        private double quantity;

        Uncovered(String name, String unit) {
            this.name = name;
            this.unit = unit;
        }
    }
}
