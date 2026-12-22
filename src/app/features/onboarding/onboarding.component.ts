import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Injector, OnInit, ViewChild, afterNextRender,
} from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, concat, defer, last, of, shareReplay, switchMap } from 'rxjs';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { Profile, StarterDish, StarterPlan, StarterPlans } from '../../core/models';
import { OnboardingService } from '../../core/onboarding.service';
import { ProfileApiService } from '../../core/profile-api.service';
import { RecommendationApiService } from '../../core/recommendation-api.service';
import { StarterPlanApiService } from '../../core/starter-plan-api.service';
import { StepperComponent } from '../../shared/stepper.component';
import { SwipeDeckComponent } from '../../shared/swipe-deck.component';

type Step = 'taste' | 'plans' | 'dishes' | 'done';

interface Deck {
  kept: StarterDish[];
  /** The dish in question first, then the rest of the plan. */
  open: StarterDish[];
  alternatives: StarterDish[];
}

const STEPS: Step[] = ['taste', 'plans', 'dishes', 'done'];

/** `excludes`: choices that contradict this one and are switched off with it. */
const TASTES = [
  { tag: 'schnell', label: 'Schnell', excludes: [], icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20', 'M12 6v6l4 2'] },
  {
    tag: 'familie', label: 'Familie', excludes: [],
    icon: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  },
  {
    tag: 'vegetarisch', label: 'Vegetarisch', excludes: ['vegan', 'fisch', 'fleisch'],
    icon: ['M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z', 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12'],
  },
  {
    tag: 'vegan', label: 'Vegan', excludes: ['vegetarisch', 'fisch', 'fleisch'],
    icon: [
      'M7 20h10', 'M10 20c5.5-2.5.8-6.4 3-10',
      'M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z',
      'M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z',
    ],
  },
  {
    tag: 'fisch', label: 'Fisch', excludes: ['vegetarisch', 'vegan'],
    icon: [
      'M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z', 'M18 12v.5',
      'M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33',
    ],
  },
  {
    tag: 'fleisch', label: 'Fleisch', excludes: ['vegetarisch', 'vegan'],
    icon: [
      'M12.5 6a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
      'M12.5 2a6.5 6.5 0 0 0-6.22 4.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3A6.5 6.5 0 0 0 12.5 2Z',
      'm18.5 6 2.19 4.5a6.48 6.48 0 0 1 .31 2 6.49 6.49 0 0 1-2.6 5.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5',
    ],
  },
];

/**
 * First start: pick a taste, take over a matching plan, swap what does not fit. Nothing is saved before the
 * last tap, so every step can be undone.
 */
@Component({
  selector: 'app-onboarding',
  templateUrl: './onboarding.component.html',
  styleUrl: './onboarding.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [StepperComponent, SwipeDeckComponent],
})
export class OnboardingComponent implements OnInit, AfterViewInit {
  readonly steps = STEPS;
  readonly tastes = TASTES;
  readonly image = toAbsoluteImageUrl;

  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild(SwipeDeckComponent) swipeDeck?: SwipeDeckComponent;

  step: Step = 'taste';
  backward = false;
  selectedTags = new Set<string>();
  starter: StarterPlans | null = null;
  plansFailed = false;
  /** Null while the user keeps the plan that is already active. */
  plan: StarterPlan | null = null;
  deck: Deck = { kept: [], open: [], alternatives: [] };
  history: Deck[] = [];
  nothingKept = false;
  householdSize = 2;
  saving = false;
  errorMessage = '';

  // Shared: saving waits for answers that are still on their way (sleeping backend).
  private readonly profile$: Observable<Profile> = this.profileApi.getProfile().pipe(shareReplay(1));
  private readonly likedTags$ = this.recommendationApi.getTaste().pipe(
    switchMap((taste) => of(taste.likedTags)),
    catchError(() => of([] as string[])),
    shareReplay(1),
  );
  private householdTouched = false;
  private tasteTouched = false;
  private plansRequest = 0;

  constructor(
    readonly onboarding: OnboardingService,
    private readonly profileApi: ProfileApiService,
    private readonly recommendationApi: RecommendationApiService,
    private readonly starterPlanApi: StarterPlanApiService,
    private readonly router: Router,
    private readonly injector: Injector,
  ) {}

  ngOnInit(): void {
    this.profile$.subscribe({
      next: (profile) => {
        if (!this.householdTouched) {
          this.householdSize = Math.max(1, profile.householdSize);
        }
      },
      error: () => undefined,
    });
    this.likedTags$.subscribe((likedTags) => {
      if (!this.tasteTouched) {
        this.selectedTags = new Set(TASTES.map((taste) => taste.tag).filter((tag) => likedTags.includes(tag)));
      }
    });
  }

  ngAfterViewInit(): void {
    this.dialog.nativeElement.showModal();
    this.focusHeading();
  }

  toggleTaste(taste: (typeof TASTES)[number]): void {
    this.tasteTouched = true;
    if (this.selectedTags.delete(taste.tag)) {
      return;
    }
    taste.excludes.forEach((tag) => this.selectedTags.delete(tag));
    this.selectedTags.add(taste.tag);
  }

  showPlans(): void {
    this.goTo('plans');
    this.loadPlans();
  }

  loadPlans(): void {
    const request = ++this.plansRequest;
    this.starter = null;
    this.plansFailed = false;
    this.starterPlanApi.getStarterPlans([...this.selectedTags]).subscribe({
      next: (starter) => {
        if (request === this.plansRequest) {
          this.starter = starter;
        }
      },
      error: () => {
        if (request === this.plansRequest) {
          this.plansFailed = true;
        }
      },
    });
  }

  averageMinutes(plan: StarterPlan): number {
    const minutes = plan.dishes.flatMap((dish) => dish.prepMinutes ?? []);
    return minutes.length ? Math.round(minutes.reduce((sum, value) => sum + value, 0) / minutes.length / 5) * 5 : 0;
  }

  choosePlan(plan: StarterPlan): void {
    const names = new Set(plan.dishes.map((dish) => dish.name));
    this.plan = plan;
    this.history = [];
    this.nothingKept = false;
    this.deck = {
      kept: [],
      open: plan.dishes,
      alternatives: (this.starter?.alternatives ?? []).filter((dish) => !names.has(dish.name)),
    };
    this.goTo('dishes');
  }

  keepActivePlan(): void {
    this.plan = null;
    this.goTo('done');
  }

  decide(keep: boolean): void {
    const [dish, ...rest] = this.deck.open;
    const [replacement, ...alternatives] = this.deck.alternatives;
    if (keep) {
      this.applyDeck({ ...this.deck, kept: [...this.deck.kept, dish], open: rest });
    } else if (replacement) {
      this.applyDeck({ ...this.deck, open: [replacement, ...rest], alternatives });
    } else {
      this.applyDeck({ ...this.deck, open: rest });
    }
  }

  keepRest(): void {
    this.applyDeck({ ...this.deck, kept: [...this.deck.kept, ...this.deck.open], open: [] });
  }

  undo(): void {
    this.deck = this.history.pop() ?? this.deck;
  }

  setHouseholdSize(size: number): void {
    this.householdTouched = true;
    this.householdSize = size;
  }

  dayLabel(index: number): string {
    if (index < 2) {
      return index ? 'Morgen' : 'Heute';
    }
    const date = new Date();
    date.setDate(date.getDate() + index);
    return new Intl.DateTimeFormat('de-DE', { weekday: 'long' }).format(date);
  }

  back(): void {
    this.errorMessage = '';
    if (this.step === 'done' && this.plan) {
      this.undo();
      this.goTo('dishes', true);
    } else if (this.step === 'done' || this.step === 'dishes') {
      this.goTo('plans', true);
    } else {
      this.goTo('taste', true);
    }
  }

  finish(): void {
    if (this.saving) {
      return;
    }
    this.saving = true;
    this.errorMessage = '';
    const saveTaste = this.likedTags$.pipe(switchMap((likedTags) => this.recommendationApi.setLikedTags([
      ...likedTags.filter((tag) => !TASTES.some((taste) => taste.tag === tag)),
      ...this.selectedTags,
    ])));
    const saveProfile = this.profile$.pipe(
      switchMap((profile) => this.profileApi.updateProfile({ ...profile, householdSize: this.householdSize })));
    // The plan comes last: trying again after an error must not create it twice.
    const savePlan = defer(() => this.plan
      ? this.starterPlanApi.create(this.plan.name, this.deck.kept.map((dish) => dish.id), this.plan.sourcePlanId)
      : of(null));
    concat(saveTaste, saveProfile, savePlan).pipe(last()).subscribe({
      next: () => {
        this.onboarding.complete();
        void this.router.navigate(['/']);
      },
      error: () => {
        this.saving = false;
        this.errorMessage = 'Das hat nicht geklappt. Prüfe deine Verbindung und tippe noch einmal.';
      },
    });
  }

  private applyDeck(deck: Deck): void {
    this.history.push(this.deck);
    this.deck = deck;
    if (deck.open.length) {
      return;
    }
    this.nothingKept = !deck.kept.length;
    this.goTo(this.nothingKept ? 'plans' : 'done', this.nothingKept);
  }

  private goTo(step: Step, backward = false): void {
    this.backward = backward;
    this.step = step;
    this.focusHeading();
  }

  private focusHeading(): void {
    afterNextRender(
      () => this.dialog.nativeElement.querySelector('h1')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}
