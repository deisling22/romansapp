package de.roman.speiseplan.starter;

import de.roman.speiseplan.dashboard.HomeDto;
import de.roman.speiseplan.dashboard.HomeService;
import de.roman.speiseplan.starter.StarterPlanDtos.CreateStarterPlanRequest;
import de.roman.speiseplan.starter.StarterPlanDtos.StarterKitDto;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/starter-plans")
public class StarterPlanController {
    private final StarterPlanService starterPlanService;
    private final HomeService homeService;

    public StarterPlanController(StarterPlanService starterPlanService, HomeService homeService) {
        this.starterPlanService = starterPlanService;
        this.homeService = homeService;
    }

    @GetMapping
    public StarterKitDto getStarterKit() {
        return starterPlanService.getStarterKit();
    }

    /** Answers with the fresh start screen, so the new plan is visible without a second request. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public HomeDto createPlan(
            @Valid @RequestBody CreateStarterPlanRequest request,
            @AuthenticationPrincipal(errorOnInvalidType = false) OAuth2User user) {
        starterPlanService.createPlan(request);
        return homeService.home(7, user);
    }
}
