import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { ConnectivityService } from './connectivity.service';
import { EatenMeal, MealLogService, tracksMeals } from './meal-log.service';
import { Home } from './models';
import { NotificationService } from './notification.service';
import { HOME_SNAPSHOT, SnapshotCacheService } from './snapshot-cache.service';

const eaten = (id: string, dishName: string, values: Partial<EatenMeal> = {}): EatenMeal => ({
  dayOffset: 0, mealSlot: 'DINNER', status: 'COOKED', planEntryId: 7, planId: 1, planName: 'Sport', dishId: 3, dishName,
  imageUrl: '', prepMinutes: null, advancePrepNote: null, portions: 1, cooksLeftovers: false, ingredientStatus: null,
  missingIngredients: [], calories: 400, protein: 40, personPortions: 1, quick: false, logId: id,
  eatenAt: '2026-03-10T18:00:00.000Z', ...values,
});
const answer = (asOf: string) => ({ asOf }) as Home;

describe('MealLogService', () => {
  let online: BehaviorSubject<boolean>;
  let http: HttpTestingController;
  let snapshots: SnapshotCacheService;
  let confirmed: string[];

  /** A new instance per call is what a restart of the app looks like. */
  function start(): MealLogService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ConnectivityService,
          useValue: { online$: online, get isOnline() { return online.value; } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    snapshots = TestBed.inject(SnapshotCacheService);
    const service = TestBed.inject(MealLogService);
    confirmed = [];
    service.confirmed$.subscribe(({ asOf }) => confirmed.push(asOf));
    return service;
  }

  const request = (method: string, id: string) =>
    http.expectOne((candidate) => candidate.method === method && candidate.url.endsWith(`/meal-log/${id}`));

  beforeEach(() => {
    localStorage.clear();
    online = new BehaviorSubject(true);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('keeps ticks through a restart without a connection and books each of them once', fakeAsync(() => {
    online.next(false);
    const offline = start();
    offline.eat(eaten('oats', 'Oats'));
    offline.eat(eaten('bar', 'Riegel', { dishId: 0, planEntryId: null, mealSlot: 'MORNING_SNACK' }));
    tick();
    expect(offline.delayed()).toBeTrue();

    const service = start();
    expect(service.pending().map(({ meal }) => meal?.dishName)).toEqual(['Oats', 'Riegel']);
    online.next(true);
    tick();
    const oats = request('PUT', 'oats');
    expect(oats.request.body).toEqual(jasmine.objectContaining({ planEntryId: 7, dishId: 3, eatenAt: '2026-03-10T18:00:00.000Z' }));
    oats.flush(answer('1'));
    tick();
    const bar = request('PUT', 'bar');
    expect(bar.request.body.snack).withContext('a new snack brings its values along').toEqual({ name: 'Riegel', calories: 400, protein: 40 });
    bar.flush(answer('2'));
    tick();

    expect(service.pending()).toEqual([]);
    expect(service.delayed()).toBeFalse();
    expect(confirmed).toEqual(['1', '2']);
    expect(snapshots.read<Home>(HOME_SNAPSHOT)?.asOf).toBe('2');
    online.next(true);
    tick();
  }));

  it('sends only the last state of a meal that changes while it is on its way', fakeAsync(() => {
    const service = start();
    const meal = eaten('dinner', 'Hähnchen');
    service.eat(meal);
    tick();
    const first = request('PUT', 'dinner');
    service.setPortions(meal, 1.5);
    service.setPortions(meal, 2);
    first.flush(answer('1'));
    tick();
    const second = request('PUT', 'dinner');
    expect(second.request.body.portions).toBe(2);
    service.takeBack('dinner');
    second.flush(answer('2'));
    tick();
    request('DELETE', 'dinner').flush(answer('3'));
    tick();

    expect(service.pending()).toEqual([]);
  }));

  it('drops what the server rejects and goes on with the rest', fakeAsync(() => {
    const service = start();
    const show = spyOn(TestBed.inject(NotificationService), 'show');
    service.eat(eaten('deleted', 'Altes Gericht'));
    service.eat(eaten('dinner', 'Hähnchen'));
    tick();
    request('PUT', 'deleted').flush(null, { status: 404, statusText: 'Not Found' });
    tick();
    request('PUT', 'dinner').flush(answer('1'));
    tick();

    expect(service.pending()).toEqual([]);
    expect(show).toHaveBeenCalledOnceWith('Altes Gericht konnte nicht gespeichert werden.');
  }));

  it('tries again by itself while the server cannot be reached', fakeAsync(() => {
    const service = start();
    service.eat(eaten('oats', 'Oats'));
    service.eat(eaten('dinner', 'Hähnchen'));
    tick();
    request('PUT', 'oats').flush(null, { status: 503, statusText: 'Service Unavailable' });
    tick();
    expect(service.delayed()).toBeTrue();
    expect(service.pending().length).withContext('nothing is lost, and the second one does not even try').toBe(2);

    tick(30_000);
    request('PUT', 'oats').flush(answer('1'));
    tick();
    request('PUT', 'dinner').flush(answer('2'));
    tick();
    expect(service.delayed()).toBeFalse();
    discardPeriodicTasks();
  }));

  it('does not track with a state that an older version has stored', () => {
    const home = { asOf: '1', dashboard: { nutritionTrackingEnabled: true } } as Home;
    expect(tracksMeals(home)).toBeTrue();
    expect(tracksMeals({ dashboard: home.dashboard } as Home)).withContext('its meals have no figures').toBeFalse();
  });

  it('does not carry anything over to another account, not even an answer that is on its way', fakeAsync(() => {
    const service = start();
    service.eat(eaten('oats', 'Oats'));
    service.eat(eaten('dinner', 'Hähnchen'));
    tick();
    const sent = request('PUT', 'oats');

    snapshots.clear();
    sent.flush(answer('1'));
    tick();

    expect(service.pending()).toEqual([]);
    expect(confirmed).toEqual([]);
    expect(snapshots.read(HOME_SNAPSHOT)).toBeNull();
    expect(start().pending()).toEqual([]);
  }));
});
