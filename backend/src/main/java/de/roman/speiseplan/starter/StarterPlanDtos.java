package de.roman.speiseplan.starter;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class StarterPlanDtos {
    private StarterPlanDtos() {
    }

    /** Everything the setup needs, so it can build and change the plan without asking again. */
    public record StarterKitDto(List<StarterDishDto> dishes, List<String> activePlanNames, int householdSize) {
    }

    /** {@code protein} in grams per serving. */
    public record StarterDishDto(
            Long id, String name, String imageUrl, Integer prepMinutes, int protein, List<String> tags) {
    }

    public record CreateStarterPlanRequest(
            @NotBlank @Size(max = 120) String name,
            @NotEmpty @Size(max = 14) List<@NotNull Long> dishIds,
            @Min(1) @Max(20) int householdSize,
            @NotNull List<String> likedTags,
            boolean shoppingList) {
    }
}
