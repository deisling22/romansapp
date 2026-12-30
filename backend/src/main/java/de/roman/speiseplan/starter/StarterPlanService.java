package de.roman.speiseplan.starter;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishIngredient;
import de.roman.speiseplan.dish.DishIngredientRepository;
import de.roman.speiseplan.dish.DishNutritionCalculator;
import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.dish.IngredientRepository;
import de.roman.speiseplan.plan.MealPlan;
import de.roman.speiseplan.plan.MealPlanRepository;
import de.roman.speiseplan.plan.MealSlot;
import de.roman.speiseplan.plan.PlanEntry;
import de.roman.speiseplan.plan.PlanEntryRepository;
import de.roman.speiseplan.profile.ProfileService;
import de.roman.speiseplan.recommendation.ContentTagResolver;
import de.roman.speiseplan.recommendation.TasteService;
import de.roman.speiseplan.schedule.PlanEntryActionService;
import de.roman.speiseplan.starter.StarterPlanDtos.CreateStarterPlanRequest;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterDishDto;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterKitDto;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Hands the setup every dish it may plan with and turns the result into the active plan. */
@Service
public class StarterPlanService {
    /** The answers of the setup; other preferences of the household stay untouched. */
    private static final Set<String> SETUP_TAGS =
            Set.of("schnell", "familie", "eiweißreich", "vegan", "vegetarisch", "fisch", "fleisch");

    private final DishRepository dishRepository;
    private final IngredientRepository ingredientRepository;
    private final DishIngredientRepository dishIngredientRepository;
    private final MealPlanRepository mealPlanRepository;
    private final PlanEntryRepository planEntryRepository;
    private final PlanEntryActionService planEntryActionService;
    private final ProfileService profileService;
    private final TasteService tasteService;

    public StarterPlanService(
            DishRepository dishRepository,
            IngredientRepository ingredientRepository,
            DishIngredientRepository dishIngredientRepository,
            MealPlanRepository mealPlanRepository,
            PlanEntryRepository planEntryRepository,
            PlanEntryActionService planEntryActionService,
            ProfileService profileService,
            TasteService tasteService) {
        this.dishRepository = dishRepository;
        this.ingredientRepository = ingredientRepository;
        this.dishIngredientRepository = dishIngredientRepository;
        this.mealPlanRepository = mealPlanRepository;
        this.planEntryRepository = planEntryRepository;
        this.planEntryActionService = planEntryActionService;
        this.profileService = profileService;
        this.tasteService = tasteService;
    }

    /** Every main dish once by name; dishes without ingredients are useless for the shopping list. */
    @Transactional(readOnly = true)
    public StarterKitDto getStarterKit() {
        // Loading dishes and ingredients first keeps the entries below from fetching them one by one
        List<Dish> dishes = dishRepository.findAll();
        ingredientRepository.findAll();
        Map<Long, List<DishIngredient>> ingredients = dishIngredientRepository
                .findByDishIdIn(dishes.stream().map(Dish::getId).toList()).stream()
                .collect(Collectors.groupingBy(entry -> entry.getDish().getId()));
        Set<Long> hidden = tasteService.hiddenDishIds();
        Set<String> skippedNames = dishes.stream()
                .filter(dish -> hidden.contains(dish.getId()))
                .map(StarterPlanService::key)
                .collect(Collectors.toCollection(HashSet::new));
        List<StarterDishDto> pool = dishes.stream()
                .filter(dish -> ContentTagResolver.usualSlot(dish) == MealSlot.DINNER)
                .filter(dish -> ingredients.containsKey(dish.getId()) && skippedNames.add(key(dish)))
                .map(dish -> new StarterDishDto(
                        dish.getId(), dish.getName(), dish.getImageUrl(), dish.getPrepMinutes(),
                        (int) Math.round(DishNutritionCalculator.proteinPerServing(dish, ingredients.get(dish.getId()))),
                        ContentTagResolver.splitTags(dish.getTags())))
                .toList();
        List<String> activePlanNames = mealPlanRepository.findAllByCreatorIsNullOrderByCreatedAtAsc().stream()
                .filter(MealPlan::isActive)
                .map(MealPlan::getName)
                .toList();
        return new StarterKitDto(pool, activePlanNames, profileService.getProfile().householdSize());
    }

    /** The new plan replaces the active ones; they stay in the list of plans. */
    @Transactional
    public void createPlan(CreateStarterPlanRequest request) {
        Map<Long, Dish> dishes = dishRepository.findAllById(request.dishIds()).stream()
                .collect(Collectors.toMap(Dish::getId, dish -> dish));
        if (!dishes.keySet().containsAll(request.dishIds())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Gericht wurde nicht gefunden.");
        }
        mealPlanRepository.findAllByCreatorIsNullOrderByCreatedAtAsc().forEach(plan -> plan.setActive(false));
        MealPlan plan = mealPlanRepository.save(new MealPlan(request.name().trim()));
        plan.setActive(true);
        List<PlanEntry> entries = new ArrayList<>();
        for (Long dishId : new LinkedHashSet<>(request.dishIds())) {
            entries.add(new PlanEntry(plan, dishes.get(dishId), entries.size()));
        }
        planEntryRepository.saveAll(entries);
        profileService.setHouseholdSize(request.householdSize());
        tasteService.replaceLikedTags(
                SETUP_TAGS, SETUP_TAGS.stream().filter(request.likedTags()::contains).toList());
        if (request.shoppingList()) {
            planEntryActionService.generateUpcomingShoppingList(null);
        }
    }

    private static String key(Dish dish) {
        return dish.getName().trim().toLowerCase();
    }
}
