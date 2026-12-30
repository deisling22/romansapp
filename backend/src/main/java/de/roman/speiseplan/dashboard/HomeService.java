package de.roman.speiseplan.dashboard;

import de.roman.speiseplan.meallog.SnackService;
import de.roman.speiseplan.pantry.UseSoonService;
import de.roman.speiseplan.schedule.ScheduleService;
import java.time.Instant;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The start screen in one request: the schedule is computed once and shared by plan, figures and
 * "use soon". On the small production instance every saved query and round trip is noticeable.
 */
@Service
public class HomeService {
    private final ScheduleService scheduleService;
    private final DashboardService dashboardService;
    private final UseSoonService useSoonService;
    private final SnackService snackService;

    public HomeService(
            ScheduleService scheduleService, DashboardService dashboardService, UseSoonService useSoonService,
            SnackService snackService) {
        this.scheduleService = scheduleService;
        this.dashboardService = dashboardService;
        this.useSoonService = useSoonService;
        this.snackService = snackService;
    }

    @Transactional(readOnly = true)
    public HomeDto home(int days, OAuth2User user) {
        Object email = user == null ? null : user.getAttributes().get("email");
        String owner = user == null ? null : email == null ? user.getName() : email.toString();
        Instant asOf = Instant.now();
        ScheduleService.Schedule schedule = scheduleService.compute(days);
        DashboardDto dashboard = dashboardService.getDashboard(schedule);
        boolean tracking = dashboard.nutritionTrackingEnabled();
        return new HomeDto(
                dashboard,
                scheduleService.toDto(schedule),
                useSoonService.useSoon(owner, schedule),
                tracking ? dashboardService.getWeek() : null,
                tracking ? snackService.usual() : null,
                asOf);
    }
}
