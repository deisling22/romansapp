package de.roman.speiseplan.dashboard;

import de.roman.speiseplan.meallog.MealLogDtos.SnackDto;
import de.roman.speiseplan.pantry.UseSoonDto;
import de.roman.speiseplan.schedule.ScheduleDtos.ScheduleDto;
import java.time.Instant;
import java.util.List;

/**
 * Everything the start screen shows; {@code week} and {@code snacks} are only filled when nutrition tracking
 * is on. {@code asOf} lets the client recognise an older answer that arrives late, e.g. from its cache.
 */
public record HomeDto(
        DashboardDto dashboard, ScheduleDto schedule, UseSoonDto useSoon, WeekNutritionDto week,
        List<SnackDto> snacks, Instant asOf) {
}
