package de.roman.speiseplan.meallog;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.meallog.MealLogDtos.LogMealRequest;
import de.roman.speiseplan.plan.CookLog;
import de.roman.speiseplan.plan.CookLog.Eaten;
import de.roman.speiseplan.plan.CookLogRepository;
import de.roman.speiseplan.plan.MealSlot;
import de.roman.speiseplan.plan.PlanEntry;
import de.roman.speiseplan.plan.PlanEntryRepository;
import de.roman.speiseplan.schedule.CookingService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * What somebody has eaten, addressed by an id the client chooses. Meals are often ticked off without a
 * connection and sent later, so both operations may be repeated without booking twice.
 */
@Service
public class MealLogService {
    private final CookLogRepository cookLogRepository;
    private final PlanEntryRepository planEntryRepository;
    private final DishRepository dishRepository;
    private final CookingService cookingService;
    private final SnackService snackService;

    public MealLogService(
            CookLogRepository cookLogRepository,
            PlanEntryRepository planEntryRepository,
            DishRepository dishRepository,
            CookingService cookingService,
            SnackService snackService) {
        this.cookLogRepository = cookLogRepository;
        this.planEntryRepository = planEntryRepository;
        this.dishRepository = dishRepository;
        this.cookingService = cookingService;
        this.snackService = snackService;
    }

    /** Books the meal; for a known id only the portions can change. */
    @Transactional
    public void put(String id, LogMealRequest request) {
        Optional<CookLog> known = cookLogRepository.findByClientId(id);
        if (known.isPresent()) {
            if (request.portions() != null) {
                cookingService.changePortions(known.get(), request.portions());
            }
            return;
        }
        Eaten eaten = cookingService.eaten(id, request.portions(), request.eatenAt());
        // The plan may have been deleted since the meal was ticked off; it was eaten all the same.
        Optional<PlanEntry> entry = Optional.ofNullable(request.planEntryId())
                .flatMap(planEntryRepository::findById)
                .filter(candidate -> candidate.getPlan().getCreator() == null);
        Dish dish = dish(request, entry);
        if (entry.isPresent()) {
            cookingService.tickOff(entry.get(), dish, eaten);
            return;
        }
        MealSlot slot = request.mealSlot() != null
                ? request.mealSlot()
                : MealSlot.snackAt(LocalTime.ofInstant(eaten.at(), ZoneId.systemDefault()));
        if (!Boolean.TRUE.equals(request.leftovers())) {
            cookingService.cookSpontaneously(dish, slot, eaten.portions(), eaten);
        } else if (!isEaten(dish, slot, eaten.at())) {
            cookingService.cookSpontaneously(dish, slot, 0, eaten);
        }
    }

    @Transactional
    public void delete(String id) {
        cookLogRepository.findByClientId(id).ifPresent(cookingService::takeBack);
    }

    /** Leftovers are there once a day; another device of the household may have ticked them off already. */
    private boolean isEaten(Dish dish, MealSlot slot, Instant at) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate day = LocalDate.ofInstant(at, zone);
        return cookLogRepository
                .findByCookedAtGreaterThanEqualAndCookedAtLessThanOrderByCookedAtAsc(
                        day.atStartOfDay(zone).toInstant(), day.plusDays(1).atStartOfDay(zone).toInstant())
                .stream()
                .anyMatch(log -> log.getMealSlot() == slot && log.getDish().getId().equals(dish.getId()));
    }

    private Dish dish(LogMealRequest request, Optional<PlanEntry> entry) {
        if (request.snack() != null) {
            return snackService.findOrCreate(request.snack());
        }
        if (request.dishId() != null) {
            return dishRepository.findById(request.dishId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Gericht wurde nicht gefunden."));
        }
        return entry.map(PlanEntry::getDish)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Plan-Eintrag wurde nicht gefunden."));
    }
}
