import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MealPlanApiService } from '../../core/meal-plan-api.service';
import { DashboardApiService } from '../../core/dashboard-api.service';
import { ShoppingListApiService } from '../../core/shopping-list-api.service';
import { Dish, MEAL_SLOT_LABELS, MealPlan, MealSlot } from '../../core/models';
import { ShareService } from '../../core/share.service';
import { RecipeSyncService } from '../../core/recipe-sync.service';
import { GamificationService } from '../../core/gamification.service';
import { NotificationService } from '../../core/notification.service';
import { ScheduleApiService } from '../../core/schedule-api.service';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { DishMatchComponent } from '../../shared/dish-match.component';
import { GrowPhotoDirective } from '../../shared/grow-photo.directive';

@Component({
    selector: 'app-plan-detail',
    templateUrl: './plan-detail.component.html',
    styleUrls: ['./plans.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, FormsModule, NgTemplateOutlet, DishMatchComponent, GrowPhotoDirective]
})
export class PlanDetailComponent implements OnInit, OnDestroy {
  dishes: Dish[] = [];
  planId = 0;
  loading = true;
  errorMessage = '';
  cookingDishId: number | null = null;
  addingToCart = false;
  successMessage = '';
  shareMessage = '';
  localClientId = '';
  localPlanName = '';
  isMatchList = false;
  plan: MealPlan | null = null;
  savingSettings = false;
  costEur: number | null = null;
  readonly slotLabels = MEAL_SLOT_LABELS;
  readonly slots = Object.keys(MEAL_SLOT_LABELS) as MealSlot[];
  private readonly localImageUrls: string[] = [];

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly dashboardApi: DashboardApiService,
    private readonly shoppingListApi: ShoppingListApiService,
    private readonly shareService: ShareService,
    private readonly recipeSync: RecipeSyncService,
    private readonly gamification: GamificationService,
    private readonly scheduleApi: ScheduleApiService,
    private readonly notifications: NotificationService,
    readonly mealPlanApi: MealPlanApiService,
  ) {}

  ngOnInit(): void {
    this.localClientId = this.route.snapshot.paramMap.get('clientId') ?? '';
    if (this.localClientId) {
      void this.loadLocal();
      return;
    }
    this.planId = Number(this.route.snapshot.paramMap.get('planId'));
    this.load();
    this.mealPlanApi.getPlans().subscribe({
      next: (plans) => {
        this.plan = plans.find((plan) => plan.id === this.planId) ?? null;
        this.costEur = this.plan?.costEur ?? null;
      },
    });
  }

  saveCost(): void {
    if (!this.plan || this.savingSettings || (this.plan.costEur ?? null) === this.costEur
        || (this.costEur !== null && this.costEur < 0)) {
      return;
    }
    this.savingSettings = true;
    this.mealPlanApi.updateCost(this.planId, this.costEur).subscribe({
      next: (plan) => {
        this.plan = plan;
        this.savingSettings = false;
      },
      error: () => {
        this.notifications.show('Die Kosten konnten nicht gespeichert werden.');
        this.savingSettings = false;
      },
    });
  }

  get roundComplete(): boolean {
    return this.dishes.length > 0 && this.dishes.every((dish) => dish.cooked);
  }

  updateSettings(settings: { active?: boolean; leftoversForLunch?: boolean }): void {
    if (this.savingSettings) {
      return;
    }
    this.savingSettings = true;
    this.scheduleApi.updatePlanSettings(this.planId, settings).subscribe({
      next: (plan) => {
        this.plan = plan;
        this.savingSettings = false;
      },
      error: () => {
        this.notifications.show('Die Plan-Einstellungen konnten nicht gespeichert werden.');
        this.savingSettings = false;
      },
    });
  }

  setMealSlot(dish: Dish, mealSlot: MealSlot): void {
    this.scheduleApi.setMealSlot(dish.planEntryId, mealSlot).subscribe({
      next: () => (dish.mealSlot = mealSlot),
      error: () => {
        this.notifications.show('Die Mahlzeit konnte nicht gespeichert werden.');
      },
    });
  }

  ngOnDestroy(): void {
    for (const imageUrl of this.localImageUrls) {
      URL.revokeObjectURL(imageUrl);
    }
  }

  get isLocal(): boolean {
    return Boolean(this.localClientId);
  }

  load(): void {
    if (this.isLocal) {
      void this.loadLocal();
      return;
    }
    this.loading = this.dishes.length === 0;
    this.mealPlanApi.getDishes(this.planId).subscribe({
      next: (dishes) => {
        this.dishes = dishes;
        this.loading = false;
      },
      error: () => {
        this.errorMessage = 'Die Gerichte dieses Plans konnten nicht geladen werden.';
        this.loading = false;
      },
    });
  }

  private async loadLocal(): Promise<void> {
    this.loading = true;
    const [plan, localDishes] = await Promise.all([
      this.recipeSync.getPlan(this.localClientId),
      this.recipeSync.listDishes(this.localClientId),
    ]);
    if (!plan) {
      this.errorMessage = 'Der lokale Plan wurde nicht gefunden.';
      this.loading = false;
      return;
    }
    this.localPlanName = plan.name;
    this.isMatchList = !!plan.matches;
    if (plan.matches) {
      this.dishes = plan.matches.map((dish, sortOrder) => ({ ...dish, sortOrder, planEntryId: 0, cooked: false }));
      this.loading = false;
      return;
    }
    this.dishes = localDishes.map((dish, index) => {
      const imageUrl = dish.image ? URL.createObjectURL(dish.image) : dish.imageUrl ?? '';
      if (dish.image) {
        this.localImageUrls.push(imageUrl);
      }
      return {
        id: -(index + 1),
        name: dish.name,
        imageUrl,
        sortOrder: index,
        planEntryId: 0,
        cooked: false,
      };
    });
    this.loading = false;
  }

  markCooked(dish: Dish): void {
    if (this.cookingDishId) {
      return;
    }
    this.cookingDishId = dish.id;
    this.dashboardApi.markCooked(dish.planEntryId).subscribe({
      next: () => {
        void this.gamification.record('COOK_DISH', String(dish.id));
        this.cookingDishId = null;
        this.load();
      },
      error: () => {
        this.notifications.show('Das Gericht konnte nicht als gekocht markiert werden.');
        this.cookingDishId = null;
      },
    });
  }

  addIngredientsToCart(): void {
    if (this.addingToCart || this.dishes.length === 0) {
      return;
    }
    this.addingToCart = true;
    this.successMessage = '';
    this.shoppingListApi.generate(this.planId).subscribe({
      next: (items) => {
        this.addingToCart = false;
        // generate() only returns items still missing after pantry stock, so an empty result means nothing new to buy.
        if (items.length === 0) {
          this.successMessage = 'Alle Zutaten sind bereits im Vorrat oder im Warenkorb.';
          return;
        }
        void this.router.navigate(['/shopping-list']);
      },
      error: () => {
        this.notifications.show('Die Zutaten konnten nicht in den Warenkorb gelegt werden.');
        this.addingToCart = false;
      },
    });
  }

  async sharePlan(): Promise<void> {
    this.shareMessage = '';
    try {
      const result = await this.shareService.share(
        'Speiseplan',
        'Schau dir diesen Speiseplan an.',
      );
      if (result === 'copied') {
        this.shareMessage = 'Link zum Plan kopiert.';
      }
    } catch {
      this.notifications.show('Der Link konnte nicht geteilt werden.');
    }
  }
}
