package de.roman.speiseplan.meallog;

import de.roman.speiseplan.plan.MealSlot;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

public final class MealLogDtos {
    private MealLogDtos() {
    }

    /**
     * A planned meal names its entry, leftovers and snacks their dish; a snack nobody has entered before
     * brings its values along. Without a slot the time of day decides.
     */
    public record LogMealRequest(
            Long planEntryId,
            Long dishId,
            @Valid NewSnack snack,
            MealSlot mealSlot,
            Boolean leftovers,
            @DecimalMin("0.1") @DecimalMax("20") Double portions,
            Instant eatenAt) {
    }

    /** Values per portion, as printed on the package. */
    public record NewSnack(
            @NotBlank @Size(max = 120) String name,
            @NotNull @DecimalMin("0") @DecimalMax("10000") Double calories,
            @NotNull @DecimalMin("0") @DecimalMax("1000") Double protein) {
    }

    /** Values per portion. */
    public record SnackDto(Long dishId, String name, String imageUrl, double calories, double protein) {
    }
}
