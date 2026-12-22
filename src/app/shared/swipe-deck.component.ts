import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, inject, input, output, signal, viewChild,
} from '@angular/core';
import { toAbsoluteImageUrl } from '../core/image-url';

export interface SwipeCard {
  id: number;
  name: string;
  imageUrl: string;
  prepMinutes?: number | null;
}

interface LeavingCard {
  key: number;
  card: SwipeCard;
  yes: boolean;
  from: number;
}

const DECIDE_DISTANCE = 65;
const FLICK_DISTANCE = 30;
const FLICK_SPEED = 0.5;
const FLICK_WINDOW_MS = 100;

/** One dish at a time: swipe, tap a button or use the arrow keys (the parent forwards them to `choose`). */
@Component({
  selector: 'app-swipe-deck',
  templateUrl: './swipe-deck.component.html',
  styleUrl: './swipe-deck.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwipeDeckComponent implements AfterViewInit {
  readonly card = input.required<SwipeCard>();
  /** Cards that show up behind the current one, depending on the decision. */
  readonly nextAfterYes = input<SwipeCard | null>(null);
  readonly nextAfterNo = input<SwipeCard | null>(null);
  readonly yesLabel = input('Mag ich');
  readonly noLabel = input('Nein');
  /** Nudges the card once to show that it can be moved. */
  readonly hint = input(false);
  readonly decided = output<boolean>();

  readonly leaving = signal<LeavingCard[]>([]);
  readonly image = toAbsoluteImageUrl;

  private readonly zone = inject(NgZone);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly front = viewChild<ElementRef<HTMLElement>>('front');
  private nextKey = 0;
  private pointer: number | null = null;
  private startX = 0;
  private trail: { x: number; at: number }[] = [];
  private offset = 0;

  ngAfterViewInit(): void {
    const stage = this.stage().nativeElement;
    // Pointer moves fire constantly; only the decision needs change detection.
    this.zone.runOutsideAngular(() => {
      stage.addEventListener('pointerdown', this.onDown);
      stage.addEventListener('pointermove', this.onMove);
      stage.addEventListener('pointerup', this.onUp);
      stage.addEventListener('pointercancel', this.onCancel);
    });
  }

  choose(yes: boolean): void {
    this.leaving.update((cards) => [...cards, { key: this.nextKey++, card: this.card(), yes, from: this.offset }]);
    this.release();
    this.decided.emit(yes);
  }

  removeLeaving(key: number): void {
    this.leaving.update((cards) => cards.filter((entry) => entry.key !== key));
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }
    this.pointer = event.pointerId;
    this.startX = event.clientX;
    this.trail = [{ x: event.clientX, at: event.timeStamp }];
    this.stage().nativeElement.setPointerCapture(event.pointerId);
    this.front()?.nativeElement.classList.remove('hint');
  };

  private readonly onMove = (event: PointerEvent): void => {
    const front = this.front()?.nativeElement;
    if (event.pointerId !== this.pointer || !front) {
      return;
    }
    this.offset = event.clientX - this.startX;
    this.trail = [...this.recentTrail(event), { x: event.clientX, at: event.timeStamp }];
    const strength = String(Math.min(1, Math.abs(this.offset) / DECIDE_DISTANCE));
    front.classList.add('dragging');
    front.style.transform = `translateX(${this.offset}px) rotate(${this.offset / 25}deg)`;
    front.style.setProperty('--yes', this.offset > 0 ? strength : '0');
    front.style.setProperty('--no', this.offset < 0 ? strength : '0');
    this.stage().nativeElement.classList.toggle('to-no', this.offset < 0);
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointer) {
      return;
    }
    const distance = Math.abs(this.offset);
    // Only the end of the gesture counts: a finger often rests on the card before it flicks.
    const from = this.recentTrail(event)[0];
    const speed = from ? (event.clientX - from.x) / (event.timeStamp - from.at) : 0;
    const flicked = distance >= FLICK_DISTANCE && speed * Math.sign(this.offset) >= FLICK_SPEED;
    if (distance >= DECIDE_DISTANCE || flicked) {
      this.zone.run(() => this.choose(this.offset > 0));
    } else {
      this.release();
    }
  };

  private readonly onCancel = (): void => this.release();

  private recentTrail(event: PointerEvent): { x: number; at: number }[] {
    return this.trail.filter((point) => event.timeStamp - point.at <= FLICK_WINDOW_MS);
  }

  private release(): void {
    const front = this.front()?.nativeElement;
    front?.classList.remove('dragging');
    front?.style.removeProperty('transform');
    front?.style.removeProperty('--yes');
    front?.style.removeProperty('--no');
    this.stage().nativeElement.classList.remove('to-no');
    this.pointer = null;
    this.offset = 0;
  }
}
