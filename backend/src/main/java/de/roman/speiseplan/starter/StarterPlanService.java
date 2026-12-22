package de.roman.speiseplan.starter;

import de.roman.speiseplan.creator.CreatorRepository;
import de.roman.speiseplan.dish.Dish;
import de.roman.speiseplan.dish.DishRepository;
import de.roman.speiseplan.plan.MealPlan;
import de.roman.speiseplan.plan.MealPlanRepository;
import de.roman.speiseplan.plan.PlanEntry;
import de.roman.speiseplan.plan.PlanEntryRepository;
import de.roman.speiseplan.plan.PlanSummaryDto;
import de.roman.speiseplan.recommendation.ContentTagResolver;
import de.roman.speiseplan.recommendation.ContentType;
import de.roman.speiseplan.recommendation.TasteService;
import de.roman.speiseplan.recommendation.TrendScoringService;
import de.roman.speiseplan.schedule.ScheduleService;
import de.roman.speiseplan.starter.StarterPlanDtos.CreateStarterPlanRequest;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterDishDto;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterPlanDto;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterPlansDto;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Offers a few short plans that fit the chosen taste and turns the swiped selection into the active plan. */
@Service
public class StarterPlanService {
    private static final int MAX_CREATOR_PLANS = 3;
    private static final int MIN_DISHES = 4;
    private static final int MAX_DISHES = 7;
    private static final int MAX_ALTERNATIVES = 24;
    private static final int QUICK_MINUTES = 20;
    private static final String VEGAN = "vegan";
    private static final String VEGETARIAN = "vegetarisch";
    private static final String QUICK = "schnell";
    private static final String MIX_NAME = "Dein Mix";

    private final CreatorRepository creatorRepository;
    private final DishRepository dishRepository;
    private final MealPlanRepository mealPlanRepository;
    private final PlanEntryRepository planEntryRepository;
    private final ScheduleService scheduleService;
    private final TasteService tasteService;
    private final TrendScoringService trendScoringService;

    public StarterPlanService(
            CreatorRepository creatorRepository,
            DishRepository dishRepository,
            MealPlanRepository mealPlanRepository,
            PlanEntryRepository planEntryRepository,
            ScheduleService scheduleService,
            TasteService tasteService,
            TrendScoringService trendScoringService) {
        this.creatorRepository = creatorRepository;
        this.dishRepository = dishRepository;
        this.mealPlanRepository = mealPlanRepository;
        this.planEntryRepository = planEntryRepository;
        this.scheduleService = scheduleService;
        this.tasteService = tasteService;
        this.trendScoringService = trendScoringService;
    }

    @Transactional(readOnly = true)
    public StarterPlansDto getStarterPlans(List<String> requestedTags) {
        Set<String> tags = requestedTags.stream()
                .map(tag -> tag.trim().toLowerCase())
                .filter(tag -> !tag.isEmpty())
                .collect(Collectors.toSet());
        Set<Long> hidden = tasteService.hiddenDishIds();
        // Loading creators and dishes first keeps the entries below from fetching them one by one
        creatorRepository.findAll();
        List<Dish> catalog = dishRepository.findAll().stream()
                .filter(dish -> !hidden.contains(dish.getId()) && fitsDiet(dish, tags))
                .toList();
        Set<Long> catalogIds = catalog.stream().map(Dish::getId).collect(Collectors.toSet());
        List<MealPlan> creatorPlans = mealPlanRepository.findAllByCreatorIsNotNullOrderByCreatedAtAsc();
        Map<Long, List<PlanEntry>> entriesByPlan = planEntryRepository
                .findByPlanIdInOrderBySortOrderAsc(creatorPlans.stream().map(MealPlan::getId).toList()).stream()
                .collect(Collectors.groupingBy(entry -> entry.getPlan().getId()));

        Map<Set<String>, Candidate> distinct = new LinkedHashMap<>();
        for (MealPlan plan : creatorPlans) {
            List<Dish> dishes = best(
                    entriesByPlan.getOrDefault(plan.getId(), List.of()).stream()
                            .map(PlanEntry::getDish)
                            .filter(dish -> catalogIds.contains(dish.getId()) && matches(dish, tags))
                            .toList(),
                    tags, Set.of(), MAX_DISHES);
            if (dishes.size() >= MIN_DISHES) {
                distinct.putIfAbsent(names(dishes), new Candidate(plan, dishes, averageScore(dishes, tags)));
            }
        }
        List<Candidate> chosen = distinct.values().stream()
                .sorted(Comparator.comparingDouble(Candidate::score).reversed())
                .limit(MAX_CREATOR_PLANS)
                .toList();
        List<StarterPlanDto> plans = new ArrayList<>(chosen.stream()
                .map(candidate -> new StarterPlanDto(
                        candidate.plan().getId(), candidate.plan().getName(),
                        candidate.plan().getCreator().getName(), toDtos(candidate.dishes())))
                .toList());

        Set<String> used = chosen.stream().flatMap(candidate -> names(candidate.dishes()).stream())
                .collect(Collectors.toSet());
        List<Dish> mix = best(catalog, tags, used, MAX_DISHES);
        boolean offerMix = !tags.isEmpty() || plans.size() < MAX_CREATOR_PLANS;
        if (offerMix && !mix.isEmpty() && chosen.stream().noneMatch(other -> names(other.dishes()).equals(names(mix)))) {
            plans.add(new StarterPlanDto(null, MIX_NAME, null, toDtos(mix)));
        }
        List<String> activePlanNames = scheduleService.activePlans().stream().map(MealPlan::getName).toList();
        return new StarterPlansDto(plans, toDtos(best(catalog, tags, used, MAX_ALTERNATIVES)), activePlanNames);
    }

    /** The new plan replaces the active ones; they stay in the list of plans. */
    @Transactional
    public PlanSummaryDto createPlan(CreateStarterPlanRequest request) {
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
        if (request.sourcePlanId() != null) {
            mealPlanRepository.findById(request.sourcePlanId())
                    .filter(source -> source.getCreator() != null)
                    .ifPresent(source -> {
                        trendScoringService.bump(ContentType.PLAN, source.getId(), 6);
                        trendScoringService.bump(ContentType.CREATOR, source.getCreator().getId(), 3);
                    });
        }
        return PlanSummaryDto.from(plan, entries.size());
    }

    /** Best matches first, unused dishes before used ones, every dish name once. */
    private static List<Dish> best(List<Dish> dishes, Set<String> tags, Set<String> used, int limit) {
        Set<String> seen = new HashSet<>();
        return dishes.stream()
                .sorted(Comparator
                        .comparingInt((Dish dish) -> score(dish, tags)).reversed()
                        .thenComparing(dish -> used.contains(key(dish))))
                .filter(dish -> seen.add(key(dish)))
                .limit(limit)
                .toList();
    }

    /** A diet is a promise, so only dishes that carry the tag count. */
    private static boolean fitsDiet(Dish dish, Set<String> tags) {
        List<String> dishTags = ContentTagResolver.splitTags(dish.getTags());
        if (tags.contains(VEGAN)) {
            return dishTags.contains(VEGAN);
        }
        return !tags.contains(VEGETARIAN) || dishTags.contains(VEGETARIAN) || dishTags.contains(VEGAN);
    }

    private static boolean matches(Dish dish, Set<String> tags) {
        return tags.stream().allMatch(tag -> tag.equals(VEGAN) || tag.equals(VEGETARIAN)) || score(dish, tags) > 0;
    }

    private static int score(Dish dish, Set<String> tags) {
        List<String> dishTags = ContentTagResolver.splitTags(dish.getTags());
        return (int) tags.stream()
                .filter(tag -> !tag.equals(VEGAN) && !tag.equals(VEGETARIAN))
                .filter(tag -> dishTags.contains(tag) || tag.equals(QUICK) && isQuick(dish))
                .count();
    }

    private static boolean isQuick(Dish dish) {
        return dish.getPrepMinutes() != null && dish.getPrepMinutes() <= QUICK_MINUTES;
    }

    private static double averageScore(List<Dish> dishes, Set<String> tags) {
        return dishes.stream().mapToInt(dish -> score(dish, tags)).average().orElse(0);
    }

    private static Set<String> names(List<Dish> dishes) {
        return dishes.stream().map(StarterPlanService::key).collect(Collectors.toSet());
    }

    private static String key(Dish dish) {
        return dish.getName().trim().toLowerCase();
    }

    private static List<StarterDishDto> toDtos(List<Dish> dishes) {
        return dishes.stream()
                .map(dish -> new StarterDishDto(dish.getId(), dish.getName(), dish.getImageUrl(), dish.getPrepMinutes()))
                .toList();
    }

    private record Candidate(MealPlan plan, List<Dish> dishes, double score) {
    }
}
