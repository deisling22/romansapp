package de.roman.speiseplan.starter;

import de.roman.speiseplan.plan.PlanSummaryDto;
import de.roman.speiseplan.starter.StarterPlanDtos.CreateStarterPlanRequest;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterPlansDto;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/starter-plans")
public class StarterPlanController {
    private final StarterPlanService starterPlanService;

    public StarterPlanController(StarterPlanService starterPlanService) {
        this.starterPlanService = starterPlanService;
    }

    @GetMapping
    public StarterPlansDto getStarterPlans(@RequestParam(defaultValue = "") List<String> tags) {
        return starterPlanService.getStarterPlans(tags);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PlanSummaryDto createPlan(@Valid @RequestBody CreateStarterPlanRequest request) {
        return starterPlanService.createPlan(request);
    }
}
