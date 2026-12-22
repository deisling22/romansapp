import { Directive, ElementRef, NgZone, OnDestroy, OnInit, input, output } from '@angular/core';
import { prefersReducedMotion } from './motion';

const START_DISTANCE = 12;
const ACTION_DISTANCE = 96;
const FLY_OUT_MS = 170;

/**
 * Swipe a row to the side to act on it (touch only); every action also needs a regular button.
 * A direction without a label does not move. The labels are drawn by `styles.scss`.
 */
@Directive({
  selector: '[appSwipeActions]',
  host: {
    '[attr.data-swipe-left]': 'swipeLeftLabel() || null',
    '[attr.data-swipe-right]': 'swipeRightLabel() || null',
  },
})
export class SwipeActionsDirective implements OnInit, OnDestroy {
  readonly swipeLeftLabel = input('');
  readonly swipeRightLabel = input('');
  readonly swipedLeft = output<void>();
  readonly swipedRight = output<void>();

  private startX = 0;
  private startY = 0;
  private pointerId: number | null = null;
  private swiping = false;
  private offset = 0;
  private flyOut?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly element: ElementRef<HTMLElement>,
    private readonly zone: NgZone,
  ) {}

  ngOnInit(): void {
    const host = this.element.nativeElement;
    host.style.touchAction = 'pan-y';
    // Pointer moves fire constantly; only the final action needs change detection.
    this.zone.runOutsideAngular(() => {
      host.addEventListener('pointerdown', this.onDown);
      host.addEventListener('pointermove', this.onMove);
      host.addEventListener('pointerup', this.onUp);
      host.addEventListener('pointercancel', this.onCancel);
    });
  }

  ngOnDestroy(): void {
    const host = this.element.nativeElement;
    clearTimeout(this.flyOut);
    host.removeEventListener('pointerdown', this.onDown);
    host.removeEventListener('pointermove', this.onMove);
    host.removeEventListener('pointerup', this.onUp);
    host.removeEventListener('pointercancel', this.onCancel);
  }

  private readonly onDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' || this.flyOut !== undefined) {
      return;
    }
    this.pointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.swiping = false;
    this.offset = 0;
  };

  private readonly onMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    const deltaX = event.clientX - this.startX;
    const deltaY = event.clientY - this.startY;
    const host = this.element.nativeElement;
    if (!this.swiping) {
      const allowed = deltaX < 0 ? this.swipeLeftLabel() : this.swipeRightLabel();
      if (!allowed || Math.abs(deltaX) < START_DISTANCE || Math.abs(deltaX) < Math.abs(deltaY) * 1.5) {
        return;
      }
      this.swiping = true;
      host.setPointerCapture(event.pointerId);
      host.style.transition = 'none';
      host.classList.add('swiping');
    }
    this.offset = Math.max(this.swipeLeftLabel() ? -Infinity : 0, Math.min(this.swipeRightLabel() ? Infinity : 0, deltaX));
    host.style.transform = `translateX(${this.offset}px)`;
    host.classList.toggle('swipe-armed', Math.abs(this.offset) >= ACTION_DISTANCE);
  };

  private readonly onUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    if (!this.swiping || Math.abs(this.offset) < ACTION_DISTANCE) {
      this.reset();
      return;
    }
    const host = this.element.nativeElement;
    const left = this.offset < 0;
    this.pointerId = null;
    host.style.transition = `transform ${FLY_OUT_MS}ms ease-in`;
    host.style.transform = `translateX(${left ? '-' : ''}100%)`;
    this.flyOut = setTimeout(() => {
      this.flyOut = undefined;
      this.zone.run(() => (left ? this.swipedLeft : this.swipedRight).emit());
      this.reset();
      // The row may stay in the list at another place: let it fade in there instead of sliding back.
      host.style.transition = 'none';
      if (!prefersReducedMotion()) {
        host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-in' });
      }
    }, prefersReducedMotion() ? 0 : FLY_OUT_MS);
  };

  private readonly onCancel = (): void => {
    if (this.flyOut === undefined) {
      this.reset();
    }
  };

  private reset(): void {
    const host = this.element.nativeElement;
    if (this.swiping) {
      // A swipe must not also toggle the row's checkbox.
      host.addEventListener('click', suppressClick, { capture: true, once: true });
      setTimeout(() => host.removeEventListener('click', suppressClick, { capture: true }), 350);
    }
    host.style.transition = 'transform 0.18s ease';
    host.style.transform = '';
    host.classList.remove('swiping', 'swipe-armed');
    this.pointerId = null;
    this.swiping = false;
    this.offset = 0;
  }
}

function suppressClick(event: Event): void {
  event.stopPropagation();
  event.preventDefault();
}
