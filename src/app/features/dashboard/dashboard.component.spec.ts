import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';
import { DashboardApiService } from '../../core/dashboard-api.service';
import { Home, MealSlot, ScheduledMeal } from '../../core/models';
import { RecommendationApiService } from '../../core/recommendation-api.service';
import { HOME_SNAPSHOT, SnapshotCacheService } from '../../core/snapshot-cache.service';
import { ShoppingListOutboxService } from '../../core/shopping-list-outbox.service';
import { DashboardComponent } from './dashboard.component';

const EVENING = new Date('2026-03-10T21:00');

/** State of an evening: today is eaten, tomorrow is planned. */
function answer(asOf: Date, date: string, next: string): Home {
  const meal = (status: 'COOKED' | 'PLANNED', dishName: string): Partial<ScheduledMeal> =>
    ({ status, dishName, mealSlot: 'DINNER' as MealSlot, logId: status === 'COOKED' ? 'log' : null });
  return {
    asOf: asOf.toISOString(), week: null, snacks: [], useSoon: { items: [], suggestions: [] },
    dashboard: { nutritionTrackingEnabled: true, proteinToday: 120 },
    schedule: {
      shoppingWindowDays: 4,
      days: [
        { dayOffset: 0, date, meals: [meal('COOKED', 'Hähnchen')] },
        { dayOffset: 1, date: next, meals: [meal('PLANNED', 'Lachs')] },
      ],
    },
  } as unknown as Home;
}

describe('DashboardComponent around midnight', () => {
  const yesterday = answer(EVENING, '2026-03-10', '2026-03-11');
  let getHome: jasmine.Spy<() => Observable<Home>>;

  function open(): DashboardComponent {
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DashboardApiService, useValue: { getHome } },
        { provide: RecommendationApiService, useValue: { getRecommendations: () => NEVER } },
        { provide: ShoppingListOutboxService, useValue: { booked$: NEVER } },
      ],
    });
    TestBed.inject(SnapshotCacheService).write(HOME_SNAPSHOT, yesterday);
    const component = TestBed.createComponent(DashboardComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  const shown = (component: DashboardComponent) => {
    const [day] = component.home!.schedule.days;
    return `${day.date} ${day.meals.map(({ dishName, status }) => `${dishName} ${status}`)}`;
  };

  beforeEach(() => {
    localStorage.clear();
    getHome = jasmine.createSpy('getHome');
  });

  afterEach(() => localStorage.clear());

  it('ignores the answer of yesterday from the cache of the service worker and asks again', fakeAsync(() => {
    jasmine.clock().mockDate(new Date('2026-03-11T07:00'));
    getHome.and.returnValue(of(yesterday));

    const component = open();
    expect(shown(component)).toBe('2026-03-11 Lachs PLANNED');
    expect(component.refreshing).toBeTrue();

    getHome.and.returnValue(of(answer(new Date(), '2026-03-11', '2026-03-12')));
    tick(30_000);
    expect(getHome).toHaveBeenCalledTimes(2);
    expect(shown(component)).toBe('2026-03-11 Hähnchen COOKED');
    expect(component.refreshing).toBeFalse();
    discardPeriodicTasks();
  }));

  it('moves on to the next day while it stays open', fakeAsync(() => {
    jasmine.clock().mockDate(new Date('2026-03-10T23:58'));
    getHome.and.returnValue(NEVER);
    const component = open();
    expect(shown(component)).toBe('2026-03-10 Hähnchen COOKED');

    tick(3 * 60_000);

    expect(shown(component)).toBe('2026-03-11 Lachs PLANNED');
    expect(component.dashboard!.proteinToday).toBe(0);
    expect(getHome).toHaveBeenCalledTimes(2);
    discardPeriodicTasks();
  }));
});
