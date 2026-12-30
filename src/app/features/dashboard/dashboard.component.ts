import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, NgZone, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent, merge, skip } from 'rxjs';
import { ConnectivityService } from '../../core/connectivity.service';
import { DashboardApiService } from '../../core/dashboard-api.service';
import { DashboardData, DishCatalogEntry, Home, Recommendations, Schedule, UseSoon, WeekNutrition } from '../../core/models';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { MealLogService, tracksMeals } from '../../core/meal-log.service';
import { OnboardingService } from '../../core/onboarding.service';
import { RecommendationApiService } from '../../core/recommendation-api.service';
import { DishMatchComponent } from '../../shared/dish-match.component';
import { GrowPhotoDirective } from '../../shared/grow-photo.directive';
import { injectGlide } from '../../shared/motion';
import { ShoppingListOutboxService } from '../../core/shopping-list-outbox.service';
import { HOME_SNAPSHOT, SnapshotCacheService } from '../../core/snapshot-cache.service';
import { UseSoonCardComponent } from '../pantry/use-soon-card.component';
import { carryOver, isoDate } from './day';
import { DayViewComponent } from './day-view.component';
import { MealScheduleComponent } from './meal-schedule.component';
import { NextShoppingComponent } from './next-shopping.component';
import { WeekNutritionComponent } from './week-nutrition.component';
import { RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';

const RECOMMENDATIONS_SNAPSHOT = 'recommendations';
/** Coming back to the open app after this time loads the screen again. */
const REFRESH_AFTER_MS = 5 * 60_000;
/** A sleeping server needs up to two minutes. */
const RETRY_DELAY_MS = 30_000;
const TODAY = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

@Component({
    selector: 'app-dashboard',
    templateUrl: './dashboard.component.html',
    styleUrls: ['./dashboard.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        DayViewComponent, MealScheduleComponent, NextShoppingComponent, WeekNutritionComponent, UseSoonCardComponent,
        RouterLink, DecimalPipe, DishMatchComponent, GrowPhotoDirective,
    ]
})
export class DashboardComponent implements OnInit {
  home: Home | null = null;
  dashboard: DashboardData | null = null;
  schedule: Schedule | null = null;
  useSoon: UseSoon | null = null;
  week: WeekNutrition | null = null;
  recommendations: Recommendations | null = null;
  loading = true;
  /** A request is on its way while older content is already on screen. */
  refreshing = false;
  errorMessage = '';
  /** Shopping window as long as it differs from the remembered one. */
  shoppingDays: number | null = null;
  readonly now = signal(new Date());

  private requestId = 0;
  private loadedAt = 0;
  /** Day of this device for which the content is shown. */
  private shownDay = '';
  private retryTimer?: ReturnType<typeof setTimeout>;
  private readonly glide = injectGlide();

  constructor(
    readonly dashboardApi: DashboardApiService,
    private readonly recommendationApi: RecommendationApiService,
    private readonly snapshots: SnapshotCacheService,
    private readonly onboarding: OnboardingService,
    private readonly outbox: ShoppingListOutboxService,
    private readonly mealLog: MealLogService,
    private readonly connectivity: ConnectivityService,
    private readonly zone: NgZone,
    private readonly destroyRef: DestroyRef,
  ) {}

  readonly imageUrl = toAbsoluteImageUrl;

  get todayLabel(): string {
    return TODAY.format(new Date());
  }

  /** Then the day is a checklist with the goal on top. */
  get tracking(): boolean {
    return tracksMeals(this.home);
  }

  get hasMeals(): boolean {
    return this.schedule?.days.some((day) => day.meals.length > 0) ?? false;
  }

  /** Values nobody has entered would look like a measured zero. */
  get nutrients(): { label: string; value: number; unit: string }[] {
    const day = this.dashboard!;
    return [
      { label: 'Kohlenhydrate', value: day.carbsToday, unit: 'g' },
      { label: 'Fett', value: day.fatToday, unit: 'g' },
      { label: 'Vitamin A', value: day.vitaminAToday, unit: 'µg' },
      { label: 'Vitamin C', value: day.vitaminCToday, unit: 'mg' },
      { label: 'Vitamin D', value: day.vitaminDToday, unit: 'µg' },
      { label: 'Vitamin K', value: day.vitaminKToday, unit: 'µg' },
      { label: 'Vitamin B12', value: day.vitaminB12Today, unit: 'µg' },
      { label: 'Folat', value: day.folateToday, unit: 'µg' },
    ].filter(({ value }) => value > 0);
  }

  displayInteger(value: number): string {
    return Math.trunc(value).toString();
  }

  ringPercent(percent: number | null): number {
    return Math.max(0, Math.min(100, percent ?? 0));
  }

  ngOnInit(): void {
    // Last known state first: a sleeping backend can take minutes to answer.
    this.applyForToday(this.snapshots.read<Home>(HOME_SNAPSHOT));
    this.recommendations = this.snapshots.read<Recommendations>(RECOMMENDATIONS_SNAPSHOT);
    this.load();
    this.loadRecommendations();
    merge(
      // A purchase that finishes after the user came back here changes what is "alles da".
      this.outbox.booked$,
      this.mealLog.planChanged$,
      this.connectivity.online$.pipe(skip(1), filter(Boolean)),
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.mealLog.confirmed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((home) => this.onScheduleChanged(home));
    // An installed app stays open for days: neither coming back to it nor midnight may leave yesterday on the screen.
    fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible'),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (!this.startNewDay() && Date.now() - this.loadedAt > REFRESH_AFTER_MS) {
        this.load();
      }
    });
    const minutes = this.zone.runOutsideAngular(() => setInterval(() => {
      this.now.set(new Date());
      this.startNewDay();
    }, 60_000));
    this.destroyRef.onDestroy(() => {
      clearInterval(minutes);
      clearTimeout(this.retryTimer);
    });
    this.onboarding.completed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((home) => {
      this.onScheduleChanged(home);
      this.loadRecommendations();
    });
  }

  /** One request delivers plan, figures and "use soon"; every change on this screen ends here. */
  load(): void {
    const requestId = ++this.requestId;
    clearTimeout(this.retryTimer);
    this.refreshing = true;
    this.dashboardApi.getHome().subscribe({
      next: (home) => {
        // Only the newest answer counts when several changes were made in a row.
        if (requestId !== this.requestId) {
          return;
        }
        this.errorMessage = '';
        // Without a quick answer from the server the service worker repeats an old one, for example from
        // yesterday evening. The late answer only reaches its cache, so the server has to be asked again.
        if (this.home && home.asOf <= this.home.asOf) {
          this.refreshing = this.connectivity.isOnline;
          if (this.refreshing) {
            this.retryTimer = setTimeout(() => this.load(), RETRY_DELAY_MS);
          }
          return;
        }
        this.refreshing = false;
        this.apply(home);
        this.snapshots.write(HOME_SNAPSHOT, home);
      },
      error: () => {
        if (requestId !== this.requestId) {
          return;
        }
        this.refreshing = false;
        this.loading = false;
        if (!this.dashboard) {
          this.errorMessage = 'Die Übersicht konnte nicht geladen werden. Bitte später erneut versuchen.';
        }
      },
    });
  }

  /** Some actions answer with the fresh screen state; then no extra request is needed. */
  onScheduleChanged(home: Home | undefined): void {
    if (!home) {
      this.load();
      return;
    }
    // Invalidates answers of older requests that are still on their way.
    this.requestId++;
    clearTimeout(this.retryTimer);
    this.refreshing = false;
    this.apply(home);
    this.snapshots.write(HOME_SNAPSHOT, home);
  }

  lessOf(dish: DishCatalogEntry, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.recommendations) {
      return;
    }
    const previous = this.recommendations;
    this.glide();
    this.recommendations = { ...previous, dishes: previous.dishes.filter((entry) => entry.id !== dish.id) };
    this.recommendationApi.lessOf(dish.id).subscribe({
      next: () => this.snapshots.write(RECOMMENDATIONS_SNAPSHOT, this.recommendations),
      error: () => (this.recommendations = previous),
    });
  }

  private startNewDay(): boolean {
    if (!this.home || this.shownDay === isoDate()) {
      return false;
    }
    this.zone.run(() => {
      this.shownDay = isoDate();
      this.applyForToday(this.home);
      this.load();
    });
    return true;
  }

  private applyForToday(known: Home | null): void {
    const home = known?.schedule?.days.length ? carryOver(known) : null;
    if (home) {
      this.apply(home);
      this.loadedAt = 0;
    }
  }

  private apply(home: Home): void {
    this.loadedAt = Date.now();
    this.shownDay = isoDate();
    this.now.set(new Date());
    this.home = home;
    this.dashboard = home.dashboard;
    this.schedule = home.schedule;
    this.useSoon = home.useSoon;
    this.week = home.week;
    this.loading = false;
  }

  private loadRecommendations(): void {
    this.recommendationApi.getRecommendations().subscribe({
      next: (recommendations) => {
        this.recommendations = recommendations;
        this.snapshots.write(RECOMMENDATIONS_SNAPSHOT, recommendations);
      },
      error: () => undefined,
    });
  }
}
