package de.roman.speiseplan.dish;

import de.roman.speiseplan.ingredient.IngredientMatcher;
import java.util.List;
import java.util.function.ToDoubleFunction;

/** Nutrition per serving: computed from the ingredients, or as entered by hand when a dish has none. */
public final class DishNutritionCalculator {
    private DishNutritionCalculator() {
    }

    public static double caloriesPerServing(Dish dish, List<DishIngredient> ingredients) {
        return perServing(dish, ingredients, Ingredient::getKcalPer100, dish.getCalories());
    }

    public static double proteinPerServing(Dish dish, List<DishIngredient> ingredients) {
        return perServing(dish, ingredients, Ingredient::getProteinPer100, dish.getProteinGrams());
    }

    /** Values per 100 g apply to the weight, so "4 Stk." of bread rolls count as 240 g and not as 4 g. */
    public static double amount(String ingredientName, String unit, double quantity, double per100) {
        return per100 * quantity * IngredientMatcher.baseFactor(ingredientName, unit) / 100.0;
    }

    private static double perServing(
            Dish dish, List<DishIngredient> ingredients, ToDoubleFunction<Ingredient> per100, Double entered) {
        if (ingredients.isEmpty()) {
            return entered == null ? 0 : entered;
        }
        return ingredients.stream()
                .mapToDouble(entry -> amount(
                        entry.getIngredient().getName(), entry.getIngredient().getUnit(), entry.getQuantityGrams(),
                        per100.applyAsDouble(entry.getIngredient())))
                .sum() / Math.max(dish.getServings(), 1);
    }
}
