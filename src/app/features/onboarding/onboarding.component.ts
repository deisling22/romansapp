import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Injector, NgZone, OnDestroy, OnInit, ViewChild,
  afterNextRender,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, shareReplay, switchMap } from 'rxjs';
import { BackendStatusService } from '../../core/backend-status.service';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { Home, StarterKit } from '../../core/models';
import { OnboardingService } from '../../core/onboarding.service';
import { HOME_SNAPSHOT, SnapshotCacheService } from '../../core/snapshot-cache.service';
import { StarterPlanApiService } from '../../core/starter-plan-api.service';
import { prefersReducedMotion } from '../../shared/motion';
import { StepperComponent } from '../../shared/stepper.component';
import { SwipeActionsDirective } from '../../shared/swipe-actions.directive';
import { STARTER_DISHES } from './starter-dishes';
import { Diet, DraftPlan, Goal, buildPlan, swapDish } from './starter-plan';

type Step = 'goal' | 'diet' | 'plan';

interface Answer {
  label: string;
  hint?: string;
  /** Liked tags that keep later suggestions in line with the answer. */
  tags: string[];
  icon: string[];
}

interface GoalAnswer extends Answer {
  id: Goal;
  /** Likely household, so most people can leave the number alone. */
  persons: number;
}

interface DietAnswer extends Answer {
  id: Diet;
}

/** Long enough to see which answer was tapped, short enough not to wait. */
const ADVANCE_MS = 220;

const GOALS: GoalAnswer[] = [
  {
    id: 'time', label: 'Zeit sparen', hint: 'Schnell auf dem Tisch', tags: ['schnell'], persons: 2,
    icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20', 'M12 6v6l4 2'],
  },
  {
    id: 'family', label: 'Familie', hint: 'Schmeckt Groß und Klein', tags: ['familie'], persons: 4,
    icon: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  },
  {
    id: 'protein', label: 'Viel Eiweiß', hint: 'Für Sport und Muskeln', tags: ['eiweißreich'], persons: 1,
    icon: [
      'M14.4 14.4 9.6 9.6',
      'M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z',
      'm21.5 21.5-1.4-1.4', 'M3.9 3.9 2.5 2.5',
      'M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z',
    ],
  },
];

const DIETS: DietAnswer[] = [
  { id: 'all', label: 'Alles', tags: [], icon: ['M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2', 'M7 2v20', 'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7'] },
  {
    id: 'fish', label: 'Fisch, kein Fleisch', tags: ['vegetarisch', 'fisch'],
    icon: [
      'M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z', 'M18 12v.5',
      'M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33',
    ],
  },
  {
    id: 'vegetarian', label: 'Vegetarisch', tags: ['vegetarisch'],
    icon: ['M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z', 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12'],
  },
  {
    id: 'vegan', label: 'Vegan', tags: ['vegan'],
    icon: [
      'M7 20h10', 'M10 20c5.5-2.5.8-6.4 3-10',
      'M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z',
      'M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z',
    ],
  },
];

/**
 * First start: two questions, then a finished plan that only needs a yes. The days on top always show the
 * plan as it stands, and nothing is saved before the last tap.
 */
@Component({
  selector: 'app-onboarding',
  templateUrl: './onboarding.component.html',
  styleUrl: './onboarding.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AsyncPipe, NgTemplateOutlet, StepperComponent, SwipeActionsDirective],
})
export class OnboardingComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly steps: Step[] = ['goal', 'diet', 'plan'];
  readonly goals = GOALS;
  readonly diets = DIETS;
  readonly days = upcomingDays();
  readonly image = toAbsoluteImageUrl;
  readonly firstStart = this.onboarding.isFirstStart();

  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;

  step: Step = 'goal';
  backward = false;
  goal: GoalAnswer | null = null;
  diet: DietAnswer | null = null;
  kit: StarterKit | null = null;
  plan: DraftPlan = buildPlan(STARTER_DISHES, 'time', 'all');
  /** The last swap, as long as it can be undone. */
  swapped: { name: string; before: DraftPlan } | null = null;
  persons = 2;
  saving = false;
  failed = false;

  // Shared: saving waits for the answer that may still be on its way (sleeping backend).
  private readonly kit$ = this.starterPlanApi.getKit().pipe(shareReplay(1));
  private personsTouched = false;
  private planBasis: unknown[] = [];
  private advance?: ReturnType<typeof setTimeout>;
  private saveRequest?: Subscription;

  constructor(
    readonly onboarding: OnboardingService,
    readonly backendStatus: BackendStatusService,
    private readonly starterPlanApi: StarterPlanApiService,
    private readonly snapshots: SnapshotCacheService,
    private readonly router: Router,
    private readonly injector: Injector,
    private readonly zone: NgZone,
  ) {}

  ngOnInit(): void {
    this.kit$.subscribe({
      next: (kit) => {
        this.kit = kit;
        if (!this.firstStart && !this.personsTouched) {
          this.persons = kit.householdSize;
        }
        if (this.step !== 'plan') {
          this.updatePlan();
        }
      },
      // The bundled dishes are enough until saving asks again.
      error: () => undefined,
    });
  }

  ngAfterViewInit(): void {
    this.dialog.nativeElement.showModal();
    this.focusHeading();
  }

  ngOnDestroy(): void {
    clearTimeout(this.advance);
    // Leaving while the server is still waking up must not start the plan later.
    this.saveRequest?.unsubscribe();
  }

  chooseGoal(goal: GoalAnswer): void {
    this.goal = goal;
    if (this.firstStart && !this.personsTouched) {
      this.persons = goal.persons;
    }
    this.advanceTo('diet');
  }

  chooseDiet(diet: DietAnswer): void {
    this.diet = diet;
    this.advanceTo('plan');
  }

  back(): void {
    clearTimeout(this.advance);
    this.failed = false;
    this.morph(() => this.goTo(this.step === 'plan' ? 'diet' : 'goal', true));
  }

  swap(index: number): void {
    this.swapped = { name: this.plan.dishes[index].name, before: this.plan };
    this.plan = swapDish(this.plan, index);
  }

  undoSwap(): void {
    this.plan = this.swapped?.before ?? this.plan;
    this.swapped = null;
  }

  setPersons(persons: number): void {
    this.personsTouched = true;
    this.persons = persons;
  }

  start(): void {
    if (this.saving) {
      return;
    }
    this.saving = true;
    this.failed = false;
    this.saveRequest = this.kit$.pipe(switchMap((kit) => {
      const ids = new Map(kit.dishes.map((dish) => [dish.name, dish.id]));
      return this.starterPlanApi.create({
        name: [this.goal!, this.diet!].filter(({ tags }) => tags.length).map(({ label }) => label).join(' · '),
        dishIds: this.plan.dishes.flatMap((dish) => ids.get(dish.name) ?? []),
        householdSize: this.persons,
        likedTags: [...this.goal!.tags, ...this.diet!.tags],
        shoppingList: this.firstStart,
      });
    })).subscribe({
      next: (home) => this.finish(home),
      error: () => {
        this.saving = false;
        this.failed = true;
      },
    });
  }

  private finish(home: Home): void {
    this.snapshots.write(HOME_SNAPSHOT, home);
    if (this.router.url === '/') {
      this.morph(() => this.onboarding.complete(home), '.meal-card.featured img');
    } else {
      this.onboarding.complete(home);
      void this.router.navigate(['/']);
    }
  }

  /** Swaps survive as long as the answers stay the same. */
  private updatePlan(): void {
    const pool = this.kit?.dishes ?? STARTER_DISHES;
    const basis = [pool, this.goal, this.diet];
    if (basis.some((part, index) => part !== this.planBasis[index])) {
      this.planBasis = basis;
      this.plan = buildPlan(pool, this.goal?.id ?? 'time', this.diet?.id ?? 'all');
      this.swapped = null;
    }
  }

  private advanceTo(step: Step): void {
    clearTimeout(this.advance);
    this.advance = setTimeout(() => this.morph(() => {
      this.updatePlan();
      this.goTo(step);
    }), ADVANCE_MS);
  }

  private goTo(step: Step, backward = false): void {
    this.backward = backward;
    this.step = step;
    this.focusHeading();
  }

  /** Fades to the next state while today's photo grows into its new place. */
  private morph(change: () => void, target?: string): void {
    if (!('startViewTransition' in document) || prefersReducedMotion()) {
      change();
      return;
    }
    let photo: HTMLElement | null = null;
    const transition = document.startViewTransition(() => {
      this.zone.run(change);
      photo = target ? document.querySelector<HTMLElement>(target) : null;
      photo?.style.setProperty('view-transition-name', 'start-photo');
    });
    // A skipped transition (slow device, hidden tab) still applies the change.
    transition.ready.catch(() => undefined);
    void transition.finished.finally(() => photo?.style.removeProperty('view-transition-name'));
  }

  private focusHeading(): void {
    afterNextRender(
      () => this.dialog.nativeElement.querySelector('h1')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}

/** Labels of the next seven days: "Heute", "Morgen", then the weekday. */
function upcomingDays(): { short: string; long: string }[] {
  return Array.from({ length: 7 }, (_, offset) => {
    if (offset < 2) {
      const label = offset ? 'Morgen' : 'Heute';
      return { short: label, long: label };
    }
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const weekday = (style: 'short' | 'long') => new Intl.DateTimeFormat('de-DE', { weekday: style }).format(date);
    return { short: weekday('short'), long: weekday('long') };
  });
}
