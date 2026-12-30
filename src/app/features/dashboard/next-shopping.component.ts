import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Schedule } from '../../core/models';
import { NotificationService } from '../../core/notification.service';
import { ScheduleApiService } from '../../core/schedule-api.service';
import { StepperComponent } from '../../shared/stepper.component';
import { dayLabel, missingIngredients } from './day';

/** Turns the plan of the next days into a shopping list. */
@Component({
  selector: 'app-next-shopping',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StepperComponent],
  template: `
    <section aria-labelledby="next-shopping-title">
      <h3 id="next-shopping-title">Nächster Einkauf für</h3>
      <app-stepper
        label="Einkaufszeitraum"
        singular="Tag"
        plural="Tage"
        decreaseLabel="Einen Tag weniger"
        increaseLabel="Einen Tag mehr"
        [max]="7"
        [(value)]="days" />
      <p aria-live="polite">
        {{ meals().length }} {{ meals().length === 1 ? 'Gericht' : 'Gerichte' }} bis {{ lastDay() }} ·
        @if (missingCount()) {
          {{ missingCount() }} {{ missingCount() === 1 ? 'Zutat fehlt' : 'Zutaten fehlen' }}
        } @else {
          alles da oder auf der Liste
        }
      </p>
      @if (missingCount()) {
        <button type="button" class="shopping-button" [disabled]="generating()" (click)="generate()">
          {{ generating() ? 'Wird erstellt ...' : 'Einkaufsliste erstellen' }}
        </button>
      } @else {
        <a class="shopping-button" routerLink="/shopping-list">Zur Einkaufsliste</a>
      }
    </section>
  `,
  styles: `
    @use '../../../styles/ios';
    :host { display: block; }
    section { display: grid; gap: 8px; padding: 0 4px; }
    h3 { margin: 12px 0 0; color: var(--label); font: var(--text-headline); }
    p { margin: 0; color: var(--label-2); font: var(--text-footnote); }
    .shopping-button { @include ios.button-tinted; width: 100%; }
  `,
})
export class NextShoppingComponent {
  readonly schedule = input.required<Schedule>();
  readonly days = model.required<number>();
  readonly generating = signal(false);

  private readonly window = computed(() => this.schedule().days.slice(0, this.days()));
  readonly lastDay = computed(() => dayLabel(this.window().at(-1)!));
  readonly meals = computed(() => this.window()
    .flatMap((day) => day.meals.filter((meal) => meal.status === 'PLANNED')));
  readonly missingCount = computed(() => new Set(this.meals().flatMap(missingIngredients)).size);

  constructor(
    private readonly scheduleApi: ScheduleApiService,
    private readonly notifications: NotificationService,
    private readonly router: Router,
  ) {}

  generate(): void {
    if (this.generating()) {
      return;
    }
    this.generating.set(true);
    this.scheduleApi.generateUpcomingShoppingList(this.days()).subscribe({
      next: () => {
        this.generating.set(false);
        void this.router.navigate(['/shopping-list']);
      },
      error: () => {
        this.generating.set(false);
        this.notifications.show('Die Einkaufsliste konnte nicht erstellt werden.');
      },
    });
  }
}
