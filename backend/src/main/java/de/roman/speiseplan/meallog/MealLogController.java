package de.roman.speiseplan.meallog;

import de.roman.speiseplan.dashboard.HomeDto;
import de.roman.speiseplan.dashboard.HomeService;
import de.roman.speiseplan.meallog.MealLogDtos.LogMealRequest;
import de.roman.speiseplan.meallog.MealLogDtos.SnackDto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** With {@code view=home} the answer is the fresh start screen, which saves the second request. */
@RestController
public class MealLogController {
    private static final int HOME_DAYS = 7;

    private final MealLogService mealLogService;
    private final SnackService snackService;
    private final HomeService homeService;

    public MealLogController(MealLogService mealLogService, SnackService snackService, HomeService homeService) {
        this.mealLogService = mealLogService;
        this.snackService = snackService;
        this.homeService = homeService;
    }

    @PutMapping("/api/meal-log/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void put(@PathVariable @Size(max = 40) String id, @Valid @RequestBody LogMealRequest request) {
        mealLogService.put(id, request);
    }

    @PutMapping(value = "/api/meal-log/{id}", params = "view=home")
    public HomeDto putForHome(
            @PathVariable @Size(max = 40) String id, @Valid @RequestBody LogMealRequest request,
            @AuthenticationPrincipal(errorOnInvalidType = false) OAuth2User user) {
        mealLogService.put(id, request);
        return homeService.home(HOME_DAYS, user);
    }

    @DeleteMapping("/api/meal-log/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) {
        mealLogService.delete(id);
    }

    @DeleteMapping(value = "/api/meal-log/{id}", params = "view=home")
    public HomeDto deleteForHome(
            @PathVariable String id, @AuthenticationPrincipal(errorOnInvalidType = false) OAuth2User user) {
        mealLogService.delete(id);
        return homeService.home(HOME_DAYS, user);
    }

    @GetMapping("/api/snacks")
    public List<SnackDto> searchSnacks(@RequestParam @NotBlank String search) {
        return snackService.search(search);
    }
}
