import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom, from, mergeMap, toArray } from 'rxjs';
import { CreatorApiService } from '../core/creator-api.service';
import { CreatorDetail, CreatorSummary } from '../core/models';
import { MealPollApiService, PublicMealPoll } from '../core/meal-poll-api.service';
import { RecipeSyncService } from '../core/recipe-sync.service';
import { toAbsoluteImageUrl } from '../core/image-url';
import { pollError } from '../features/meal-polls/poll-errors';

interface Card { id: number; name: string; imageUrl: string; prepMinutes?: number | null }

@Component({
  selector: 'app-dish-match',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './dish-match.component.html',
  styleUrl: './dish-match.component.scss',
})
export class DishMatchComponent {
  @Input() dishes: Card[] = [];
  @Input() title = '';
  @Input() creator?: CreatorDetail;
  @Input() creators?: CreatorSummary[];
  @Input() poll?: PublicMealPoll;
  @Input() voter = '';
  @Input() label = 'Gerichte-Match';
  readonly submitted = output<void>();
  @ViewChild('dialog') private dialog!: ElementRef<HTMLDialogElement>;
  private readonly api = inject(CreatorApiService);
  private readonly polls = inject(MealPollApiService);
  private readonly router = inject(Router);
  private readonly storage = inject(RecipeSyncService);
  readonly image = toAbsoluteImageUrl;
  readonly Math = Math;
  cards: Card[] = [];
  decisions: boolean[] = [];
  name = '';
  saving = false;
  loading = false;
  review = false;
  error = '';
  offset = 0;
  private pointer?: number;
  private startX = 0;

  get liked(): Card[] { return this.cards.filter((card, index) => this.decisions[index]); }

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

  begin(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    this.pointer = event.pointerId;
    this.startX = event.clientX;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  move(event: PointerEvent): void {
    if (this.pointer === event.pointerId) this.offset = event.clientX - this.startX;
  }

  end(event: PointerEvent): void {
    if (this.pointer !== event.pointerId) return;
    const distance = event.clientX - this.startX;
    this.resetDrag();
    if (Math.abs(distance) >= 65) this.choose(distance > 0);
  }

  resetDrag(): void {
    this.pointer = undefined;
    this.offset = 0;
  }

  choose(like: boolean): void {
    if (this.review || !this.cards[this.decisions.length]) return;
    this.resetDrag();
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