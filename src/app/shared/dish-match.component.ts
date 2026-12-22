import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom, from, mergeMap, toArray } from 'rxjs';
import { CreatorApiService } from '../core/creator-api.service';
import { CreatorDetail, CreatorSummary } from '../core/models';
import { MealPollApiService, PublicMealPoll } from '../core/meal-poll-api.service';
import { RecipeSyncService } from '../core/recipe-sync.service';
import { pollError } from '../features/meal-polls/poll-errors';
import { SwipeCard, SwipeDeckComponent } from './swipe-deck.component';

@Component({
  selector: 'app-dish-match',
  imports: [FormsModule, SwipeDeckComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './dish-match.component.html',
  styleUrl: './dish-match.component.scss',
})
export class DishMatchComponent {
  @Input() dishes: SwipeCard[] = [];
  @Input() title = '';
  @Input() creator?: CreatorDetail;
  @Input() creators?: CreatorSummary[];
  @Input() poll?: PublicMealPoll;
  @Input() voter = '';
  @Input() label = 'Gerichte-Match';
  readonly submitted = output<void>();
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  @ViewChild(SwipeDeckComponent) deck?: SwipeDeckComponent;
  private readonly api = inject(CreatorApiService);
  private readonly polls = inject(MealPollApiService);
  private readonly router = inject(Router);
  private readonly storage = inject(RecipeSyncService);
  cards: SwipeCard[] = [];
  decisions: boolean[] = [];
  name = '';
  saving = false;
  loading = false;
  review = false;
  error = '';

  get liked(): SwipeCard[] { return this.cards.filter((card, index) => this.decisions[index]); }

  async start(): Promise<void> {
    if (this.loading || this.saving) return;
    this.error = '';
    this.review = false;
    this.decisions = [];
    this.cards = [];
    this.loading = true;
    this.dialog.nativeElement.showModal();
    const now = new Date();
    this.name = this.title ? `${this.title} · Favoriten` : `Meine Favoriten · ${now.toLocaleDateString('de-DE')} ${now.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'})}`;
    try {
      if (this.poll) {
        this.cards = this.poll.options.map(option => ({ ...option, id: option.entryId }));
        return;
      }
      let source = this.dishes;
      if (this.creator || this.creators) {
        const profiles = this.creator ? [this.creator] : await firstValueFrom(from(this.creators ?? []).pipe(
          mergeMap(profile => this.api.getCreator(profile.id), 4), toArray()));
        const plans = profiles.flatMap(profile => profile.plans.map(plan => ({creatorId: profile.id, planId: plan.id})));
        source = (await firstValueFrom(from(plans).pipe(
          mergeMap(plan => this.api.getPlanDishes(plan.creatorId, plan.planId), 4), toArray()))).flat();
      }
      this.cards = [...new Map(source.map(card => [card.id, card])).values()];
    } catch {
      this.error = 'Die Gerichte konnten nicht geladen werden. Bitte versuche es erneut.';
    } finally {
      this.loading = false;
    }
  }

  decide(like: boolean): void {
    this.decisions.push(like);
    this.review = this.decisions.length === this.cards.length;
  }

  undo(): void {
    this.decisions.pop();
    this.review = false;
    this.error = '';
  }

  async save(): Promise<void> {
    if (this.saving || !this.review) return;
    this.error = '';
    this.saving = true;
    try {
      const liked = this.liked;
      if (this.poll) {
        const disliked = this.cards.filter((card, index) => !this.decisions[index]);
        await firstValueFrom(this.polls.vote(this.poll.id, this.voter.trim(), [...liked, ...disliked].map(card => card.id), liked.length));
        this.dialog.nativeElement.close();
        this.submitted.emit();
      } else {
        const id = await this.storage.saveMatches(this.name, liked);
        this.dialog.nativeElement.close();
        await this.router.navigate(['/local-plans', id]);
      }
    } catch (error) {
      this.error = this.poll ? pollError(error, 'Stimme nicht gespeichert. Bitte erneut versuchen.') : 'Der Plan konnte nicht auf diesem Gerät gespeichert werden.';
    } finally {
      this.saving = false;
    }
  }
}