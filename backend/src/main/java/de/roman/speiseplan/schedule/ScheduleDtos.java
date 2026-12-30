package de.roman.speiseplan.schedule;

import de.roman.speiseplan.plan.MealSlot;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class ScheduleDtos {
    private ScheduleDtos() {
    }

    public record ScheduleDto(List<ScheduleDayDto> days, int shoppingWindowDays) {
    }

    public record ScheduleDayDto(int dayOffset, LocalDate date, List<ScheduledMealDto> meals) {
    }

    /**
     * {@code calories} and {@code protein} are per portion; {@code personPortions} is what one person eats or
     * has eaten. {@code quick} dishes need no cooking. {@code logId} and {@code eatenAt} exist once the meal
     * was eaten.
     */
    public record ScheduledMealDto(
            int dayOffset,
            String mealSlot,
            String status,
            boolean nextToCook,
            Long planEntryId,
            Long planId,
            String planName,
            Long dishId,
            String dishName,
            String imageUrl,
            Integer prepMinutes,
            String advancePrepNote,
            double portions,
            boolean cooksLeftovers,
            String ingredientStatus,
            List<MissingIngredientDto> missingIngredients,
            double calories,
            double protein,
            double personPortions,
            boolean quick,
            String logId,
            Instant eatenAt) {
    }

    public record MissingIngredientDto(String ingredientName, String unit, double missingQuantity, double uncoveredQuantity) {
    }

    /** {@code calories} and {@code protein} are per portion. */
    public record ReplacementSuggestionDto(
            Long dishId,
            String name,
            String imageUrl,
            Integer prepMinutes,
            int ingredientCount,
            int missingCount,
            int coveragePercent,
            double calories,
            double protein) {
    }

    public record SwapEntryRequest(@NotNull Long otherEntryId) {
    }

    public record ReplaceDishRequest(@NotNull Long dishId) {
    }

    public record MealSlotRequest(@NotNull MealSlot mealSlot) {
    }

    /** Place of an entry in the rotation; sending it back undoes a move. */
    public record EntryPositionDto(@NotNull Integer sortOrder, Integer priorityOrder) {
    }
}
