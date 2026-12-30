package de.roman.speiseplan.meallog;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishIngredient;
import de.roman.speiseplan.dish.DishIngredientRepository;
import de.roman.speiseplan.dish.DishNutritionCalculator;
import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.meallog.MealLogDtos.NewSnack;
import de.roman.speiseplan.meallog.MealLogDtos.SnackDto;
import de.roman.speiseplan.plan.CookLogRepository;
import de.roman.speiseplan.plan.MealSlot;
import de.roman.speiseplan.recommendation.TasteService;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Snacks are ordinary small dishes with a tag, so shopping list and pantry work for them as well. */
@Service
public class SnackService {
    private static final int MAX_RESULTS = 8;
    private static final Duration HISTORY = Duration.ofDays(30);

    private final DishRepository dishRepository;
    private final DishIngredientRepository dishIngredientRepository;
    private final CookLogRepository cookLogRepository;
    private final TasteService tasteService;

    public SnackService(
            DishRepository dishRepository,
            DishIngredientRepository dishIngredientRepository,
            CookLogRepository cookLogRepository,
            TasteService tasteService) {
        this.dishRepository = dishRepository;
        this.dishIngredientRepository = dishIngredientRepository;
        this.cookLogRepository = cookLogRepository;
        this.tasteService = tasteService;
    }

    /** What the household eats between meals, most frequent first, filled up with other snacks that fit its diet. */
    @Transactional(readOnly = true)
    public List<SnackDto> usual() {
        Map<Long, Long> eaten = cookLogRepository.countSnacksByDish(
                        Instant.now().minus(HISTORY), Stream.of(MealSlot.values()).filter(MealSlot::isSnack).toList())
                .stream()
                .collect(Collectors.toMap(row -> (Long) row[0], row -> (Long) row[1]));
        List<Dish> others = dishRepository.search(null, MealSlot.SNACK_TAG).stream()
                .filter(tasteService.suggestible())
                .toList();
        return toDtos(Stream.concat(dishRepository.findAllById(eaten.keySet()).stream(), others.stream())
                .distinct()
                .sorted(Comparator.comparing((Dish dish) -> eaten.getOrDefault(dish.getId(), 0L), Comparator.reverseOrder())
                        .thenComparing(dish -> !eaten.containsKey(dish.getId()))
                        // An own snack that was never eaten is usually a mistake that was taken back
                        .thenComparing(dish -> dish.getHouseholdId() != null)
                        .thenComparing(Dish::getId)));
    }

    /** Anything in the catalog can be eaten between meals. */
    @Transactional(readOnly = true)
    public List<SnackDto> search(String text) {
        return toDtos(dishRepository.search(text.trim(), null).stream()
                .sorted(Comparator.comparing((Dish dish) -> dish.getTags() == null
                        || !dish.getTags().contains(MealSlot.SNACK_TAG))));
    }

    /** The same name means the same snack, also when it was entered twice while offline; the latest values count. */
    @Transactional
    public Dish findOrCreate(NewSnack snack) {
        String name = snack.name().trim();
        Dish dish = dishRepository.search(name, MealSlot.SNACK_TAG).stream()
                .filter(known -> known.getHouseholdId() != null && known.getName().equalsIgnoreCase(name))
                .findFirst()
                .orElseGet(() -> {
                    Dish created = new Dish(name, "");
                    created.setTags(MealSlot.SNACK_TAG);
                    return created;
                });
        dish.enterEnergy(snack.calories(), snack.protein());
        return dishRepository.save(dish);
    }

    private List<SnackDto> toDtos(Stream<Dish> dishes) {
        // Copied plans bring the same dish several times
        Set<String> names = new HashSet<>();
        List<Dish> selected = dishes
                .filter(dish -> names.add(dish.getName().trim().toLowerCase(Locale.ROOT)))
                .limit(MAX_RESULTS)
                .toList();
        if (selected.isEmpty()) {
            return List.of();
        }
        Map<Long, List<DishIngredient>> ingredients = dishIngredientRepository
                .findByDishIdIn(selected.stream().map(Dish::getId).toList()).stream()
                .collect(Collectors.groupingBy(entry -> entry.getDish().getId()));
        return selected.stream()
                .map(dish -> {
                    List<DishIngredient> own = ingredients.getOrDefault(dish.getId(), List.of());
                    return new SnackDto(
                            dish.getId(), dish.getName(), dish.getImageUrl(),
                            DishNutritionCalculator.caloriesPerServing(dish, own),
                            DishNutritionCalculator.proteinPerServing(dish, own));
                })
                .toList();
    }
}
