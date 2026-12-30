package de.roman.speiseplan.schedule;

import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishIngredientRepository;
import de.roman.speiseplan.pantry.PantryService;
import de.roman.speiseplan.pantry.UsedStock;
import de.roman.speiseplan.plan.CookLog;
import de.roman.speiseplan.plan.CookLog.Eaten;
import de.roman.speiseplan.plan.CookLogRepository;
import de.roman.speiseplan.plan.MealPlan;
import de.roman.speiseplan.plan.MealSlot;
import de.roman.speiseplan.plan.PlanEntry;
import de.roman.speiseplan.plan.PlanEntryRepository;
import de.roman.speiseplan.plan.PortionCalculator;
import de.roman.speiseplan.profile.ProfileDto;
import de.roman.speiseplan.profile.ProfileService;
import de.roman.speiseplan.recommendation.ContentType;
import de.roman.speiseplan.recommendation.TrendScoringService;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Books meals (cook log, pantry, rotation of the plan) and takes them back. */
@Service
public class CookingService {
    private static final double TREND_WEIGHT = 4;

    private final PlanEntryRepository planEntryRepository;
    private final CookLogRepository cookLogRepository;
    private final DishIngredientRepository dishIngredientRepository;
    private final PantryService pantryService;
    private final ProfileService profileService;
    private final TrendScoringService trendScoringService;

    public CookingService(
            PlanEntryRepository planEntryRepository,
            CookLogRepository cookLogRepository,
            DishIngredientRepository dishIngredientRepository,
            PantryService pantryService,
            ProfileService profileService,
            TrendScoringService trendScoringService) {
        this.planEntryRepository = planEntryRepository;
        this.cookLogRepository = cookLogRepository;
        this.dishIngredientRepository = dishIngredientRepository;
        this.pantryService = pantryService;
        this.profileService = profileService;
        this.trendScoringService = trendScoringService;
    }

    @Transactional
    public void markCooked(Long planEntryId) {
        PlanEntry entry = planEntryRepository.findById(planEntryId)
                .filter(candidate -> candidate.getPlan().getCreator() == null)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Plan-Eintrag wurde nicht gefunden."));
        tickOff(entry, entry.getDish(), eatenNow());
    }

    public Eaten eatenNow() {
        return eaten(null, null, null);
    }

    /** What the caller leaves open is the usual portion, eaten right now. */
    public Eaten eaten(String clientId, Double portions, Instant at) {
        Instant now = Instant.now();
        // The clock of a phone may be ahead; the database keeps microseconds at most.
        Instant when = (at == null || at.isAfter(now) ? now : at).truncatedTo(ChronoUnit.MILLIS);
        return new Eaten(
                clientId, portions == null ? profileService.getProfile().defaultPortionSize() : portions, when);
    }

    /** Books a planned meal and moves the rotation on; doing so twice on one day changes nothing. */
    @Transactional
    public void tickOff(PlanEntry entry, Dish dish, Eaten eaten) {
        MealPlan plan = entry.getPlan();
        if (entry.isCooked()) {
            if (onSameDay(entry.getCookedAt(), eaten.at())) {
                return;
            }
            List<PlanEntry> slotEntries = planEntryRepository.findByPlanIdAndMealSlot(plan.getId(), entry.getMealSlot());
            // A cooked entry is only offered again once the whole slot is done, so this starts the next round.
            if (slotEntries.stream().allMatch(PlanEntry::isCooked)) {
                slotEntries.forEach(PlanEntry::resetCooked);
            }
        }

        ProfileDto profile = profileService.getProfile();
        // Whoever eats more or less than usual changes what the household cooks.
        double cooked = PortionCalculator.mealPortions(profile, plan, entry.getMealSlot())
                + eaten.portions() - profile.defaultPortionSize();
        CookLog log = new CookLog(entry, dish, PortionCalculator.cooksLeftovers(plan, entry.getMealSlot()), eaten);
        entry.markCooked(eaten.at());
        entry.setPriorityOrder(null);
        book(log, cooked);
    }

    /** Books a meal outside of the plan; {@code cookedPortions} is 0 for leftovers, which take nothing from the pantry. */
    @Transactional
    public void cookSpontaneously(Dish dish, MealSlot slot, double cookedPortions, Eaten eaten) {
        book(new CookLog(dish, slot, eaten), cookedPortions);
    }

    @Transactional
    public void changePortions(CookLog log, double portions) {
        double difference = portions - log.portionsOr(profileService.getProfile().defaultPortionSize());
        if (difference == 0) {
            return;
        }
        log.setPortions(portions);
        // Unknown for old rows and 0 for leftovers: then the pantry was not involved.
        if (log.getCookedPortions() != null && log.getCookedPortions() > 0) {
            pantryService.putBack(log.getUsedStock());
            takeStock(log, log.getCookedPortions() + difference);
        }
    }

    /** As if the meal had never been ticked off: pantry, plan and figures return to where they were. */
    @Transactional
    public void takeBack(CookLog log) {
        pantryService.putBack(log.getUsedStock());
        if (log.getPlanEntryId() != null) {
            planEntryRepository.findById(log.getPlanEntryId())
                    // Cooked again in the meantime: then this meal no longer decides about the entry.
                    .filter(entry -> log.getCookedAt().equals(entry.getCookedAt()))
                    .ifPresent(entry -> {
                        if (log.getPreviousCookedAt() == null) {
                            entry.resetCooked();
                        } else {
                            entry.markCooked(log.getPreviousCookedAt());
                        }
                        entry.setPriorityOrder(log.getPriorityOrder());
                    });
        }
        trendScoringService.bump(ContentType.DISH, log.getDish().getId(), -TREND_WEIGHT);
        cookLogRepository.delete(log);
    }

    private void book(CookLog log, double cookedPortions) {
        takeStock(log, cookedPortions);
        cookLogRepository.save(log);
        trendScoringService.bump(ContentType.DISH, log.getDish().getId(), TREND_WEIGHT);
    }

    private void takeStock(CookLog log, double portions) {
        Dish dish = log.getDish();
        List<UsedStock> used = portions <= 0
                ? List.of()
                : pantryService.consume(
                        dishIngredientRepository.findByDishId(dish.getId()),
                        PortionCalculator.ingredientFactor(dish, portions));
        log.cooked(portions, used);
    }

    private static boolean onSameDay(Instant cookedAt, Instant eatenAt) {
        if (cookedAt == null) {
            return false;
        }
        ZoneId zone = ZoneId.systemDefault();
        return LocalDate.ofInstant(cookedAt, zone).equals(LocalDate.ofInstant(eatenAt, zone));
    }
}
