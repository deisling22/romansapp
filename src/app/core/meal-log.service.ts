import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { Subject, firstValueFrom } from 'rxjs';
import { ConnectivityService } from './connectivity.service';
import { DashboardApiService, MealLogRequest } from './dashboard-api.service';
import { Home, ScheduledMeal } from './models';
import { NotificationService } from './notification.service';
import { HOME_SNAPSHOT, SnapshotCacheService } from './snapshot-cache.service';

const QUEUE = 'meal-log';
const RETRY_DELAY_MS = 30_000;

export type EatenMeal = ScheduledMeal & { logId: string; eatenAt: string };

/** What the server does not know yet, at most one entry per meal. */
export interface PendingMeal {
  id: string;
  /** Missing when the meal is taken back. */
  request?: MealLogRequest;
  /** How the meal looks until the server answers; missing when it disappears. */
  meal?: ScheduledMeal;
}

/**
 * The household follows what it eats. A state from an older version, stored on the device or sent by a server
 * that is not updated yet, lacks the figures this needs.
 */
export const tracksMeals = (home: Home | null): boolean =>
  !!home?.asOf && home.dashboard.nutritionTrackingEnabled;

/**
 * Meals are ticked off in changing rooms and while the server is asleep. Every tick is therefore stored on
 * the device first and sent until the server confirms it; the server books repeated requests only once.
 */
@Injectable({ providedIn: 'root' })
export class MealLogService {
  readonly pending = signal<readonly PendingMeal[]>(this.snapshots.read<PendingMeal[]>(QUEUE) ?? []);
  /** The last attempt failed, the next one follows by itself. */
  readonly delayed = signal(false);
  /** The start screen shows the sheet for entering a snack; the menu asks for it from every screen. */
  readonly snackSheet = signal(false);
  /** Something else than a tick has changed the plan, so the start screen has to be loaded again. */
  readonly planChanged$ = new Subject<void>();
  private readonly confirmedSubject = new Subject<Home>();
  /** Fresh start screen from the answer to a tick. */
  readonly confirmed$ = this.confirmedSubject.asObservable();
  private sending = false;
  /** Counts the sign-ins; an answer for the household before must not reach the screen of the next one. */
  private household = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly api: DashboardApiService,
    private readonly snapshots: SnapshotCacheService,
    private readonly notifications: NotificationService,
    private readonly connectivity: ConnectivityService,
  ) {
    // Another account means another household
    this.snapshots.cleared$.subscribe(() => {
      this.household++;
      this.pending.set([]);
    });
    this.connectivity.online$.subscribe(() => void this.flush());
    // Phones stop the timers of an app in the background
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.flush();
      }
    });
  }

  eat(meal: EatenMeal, leftovers = false): void {
    this.enqueue({
      id: meal.logId,
      meal,
      request: {
        planEntryId: meal.planEntryId ?? undefined,
        dishId: meal.dishId || undefined,
        snack: meal.dishId ? undefined : { name: meal.dishName, calories: meal.calories, protein: meal.protein },
        mealSlot: meal.mealSlot,
        leftovers,
        portions: meal.personPortions,
        eatenAt: meal.eatenAt,
      },
    });
  }

  setPortions(meal: EatenMeal, portions: number): void {
    const eaten = { ...meal, personPortions: portions };
    const waiting = this.pending().find(({ id }) => id === meal.logId)?.request;
    if (waiting) {
      this.enqueue({ id: meal.logId, meal: eaten, request: { ...waiting, portions } });
    } else {
      this.eat(eaten);
    }
  }

  /** `meal` is what takes its place, usually the same dish as an open meal. */
  takeBack(id: string, meal?: ScheduledMeal): void {
    this.enqueue({ id, meal });
  }

  /** Sends everything that is waiting, oldest first. */
  async flush(): Promise<void> {
    if (this.sending || !this.pending().length) {
      return;
    }
    clearTimeout(this.retryTimer);
    if (!this.connectivity.isOnline) {
      this.delayed.set(true);
      return;
    }
    this.sending = true;
    const tried = new Set<PendingMeal>();
    // An entry that changes while it is being sent is a new object and gets its turn, too
    for (let entry; (entry = this.pending().find((candidate) => !tried.has(candidate))); ) {
      tried.add(entry);
      const household = this.household;
      try {
        const home = await firstValueFrom(
          entry.request ? this.api.logMeal(entry.id, entry.request) : this.api.takeMealBack(entry.id));
        if (household !== this.household) {
          continue;
        }
        this.settle(entry);
        this.snapshots.write(HOME_SNAPSHOT, home);
        this.confirmedSubject.next(home);
      } catch (error) {
        if (household !== this.household) {
          continue;
        }
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        if (status >= 400 && status < 500 && status !== 409) {
          this.settle(entry);
          this.notifications.show(`${entry.meal?.dishName ?? 'Die Mahlzeit'} konnte nicht gespeichert werden.`);
        } else if (status !== 500) {
          // Not reachable: the others would fail as well
          break;
        }
      }
    }
    this.sending = false;
    this.delayed.set(this.pending().length > 0);
    if (this.delayed()) {
      this.retryTimer = setTimeout(() => void this.flush(), RETRY_DELAY_MS);
    }
  }

  private enqueue(entry: PendingMeal): void {
    const queue = this.pending();
    this.store(queue.some(({ id }) => id === entry.id)
      ? queue.map((known) => (known.id === entry.id ? entry : known))
      : [...queue, entry]);
    void this.flush();
  }

  private settle(entry: PendingMeal): void {
    this.store(this.pending().filter((candidate) => candidate !== entry));
  }

  private store(queue: readonly PendingMeal[]): void {
    this.pending.set(queue);
    this.snapshots.write(QUEUE, queue);
  }
}
