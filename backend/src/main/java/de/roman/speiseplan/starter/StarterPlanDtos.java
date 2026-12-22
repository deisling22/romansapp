package de.roman.speiseplan.starter;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class StarterPlanDtos {
    private StarterPlanDtos() {
    }

    /** {@code alternatives} replace rejected dishes; they may overlap with the dishes of a plan. */
    public record StarterPlansDto(
            List<StarterPlanDto> plans, List<StarterDishDto> alternatives, List<String> activePlanNames) {
    }

    /** {@code sourcePlanId} and {@code creatorName} are null for the mix from the whole catalog. */
    public record StarterPlanDto(
            Long sourcePlanId, String name, String creatorName, List<StarterDishDto> dishes) {
    }

    public record StarterDishDto(Long id, String name, String imageUrl, Integer prepMinutes) {
    }

    public record CreateStarterPlanRequest(
            @NotBlank @Size(max = 120) String name,
            @NotEmpty @Size(max = 14) List<@NotNull Long> dishIds,
            Long sourcePlanId) {
    }
}
