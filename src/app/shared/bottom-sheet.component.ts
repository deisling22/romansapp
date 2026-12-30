import {
  AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnDestroy, inject, input, output, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, merge } from 'rxjs';

/** After opening and closing, the second half of a double tap must not hit what is under the finger now. */
const DOUBLE_TAP_MS = 400;

/** Panel at the bottom edge, in reach of the thumb. A tap beside it, Escape and its button close it. */
@Component({
  selector: 'app-bottom-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      [class.arriving]="arriving()"
      [class.leaving]="leaving()"
      [attr.aria-label]="label()"
      (click)="closeBeside($event)"
      (cancel)="dismiss($event)"
      (close)="closed.emit()">
      <div class="panel">
        <button type="button" class="close" aria-label="Schließen" (click)="close()">×</button>
        <ng-content />
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(560px, 100%);
      max-width: none;
      max-height: calc(88dvh - var(--keyboard, 0px));
      margin: auto auto var(--keyboard, 0px);
      padding: 0;
      overflow: auto;
      overscroll-behavior: contain;
      border: 0;
      border-radius: 22px 22px 0 0;
      background: var(--bg);
      box-shadow: var(--shadow-float);
      color: var(--label);
      scrollbar-width: none;
      transition: transform 280ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    @starting-style {
      dialog[open] { transform: translateY(100%); }
    }
    dialog::backdrop {
      background: rgba(0, 0, 0, 0.32);
      transition: opacity 200ms ease-out;
    }
    @starting-style {
      dialog[open]::backdrop { opacity: 0; }
    }
    .arriving,
    .leaving {
      pointer-events: none;
    }
    .leaving {
      transform: translateY(100%);
      transition: transform 200ms ease-in;
    }
    .leaving::backdrop {
      opacity: 0;
    }
    .panel {
      display: grid;
      gap: 14px;
      padding: 22px 16px max(24px, env(safe-area-inset-bottom));
    }
    .panel::before {
      position: absolute;
      top: 8px;
      left: calc(50% - 18px);
      width: 36px;
      height: 5px;
      border-radius: 3px;
      background: var(--fill-strong);
      content: '';
    }
    .close {
      position: absolute;
      top: 16px;
      right: 8px;
      z-index: 1;
      width: 44px;
      height: 44px;
      border: 0;
      background: transparent;
      color: var(--label-2);
      cursor: pointer;
      font-size: 1.7rem;
      line-height: 1;
    }
  `,
})
export class BottomSheetComponent implements AfterViewInit, OnDestroy {
  readonly label = input.required<string>();
  /** The sheet has left the screen and can be removed. */
  readonly closed = output<void>();
  readonly arriving = signal(true);
  readonly leaving = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly destroyRef = inject(DestroyRef);
  private timer?: ReturnType<typeof setTimeout>;

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
    this.timer = setTimeout(() => this.arriving.set(false), DOUBLE_TAP_MS);
    this.stayAboveKeyboard();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  /** The dialog stays open, and the page behind it out of reach, until the second tap is over. */
  close(): void {
    if (!this.leaving()) {
      this.leaving.set(true);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.dialog().nativeElement.close(), DOUBLE_TAP_MS);
    }
  }

  /** Not as an expression in the template: its `false` would cancel every click inside of the sheet. */
  closeBeside(event: Event): void {
    if (event.target === this.dialog().nativeElement) {
      this.close();
    }
  }

  dismiss(event: Event): void {
    event.preventDefault();
    this.close();
  }

  /** Phones lay the keyboard over the page instead of making the page smaller. */
  private stayAboveKeyboard(): void {
    const viewport = window.visualViewport;
    const dialog = this.dialog().nativeElement;
    let covered = 0;
    if (!viewport) {
      return;
    }
    merge(fromEvent(viewport, 'resize'), fromEvent(viewport, 'scroll')).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const bottom = dialog.offsetTop + dialog.offsetHeight + covered;
      // A zoomed page shows less as well, but there the sheet has to stay where it is
      covered = viewport.scale > 1 ? 0 : Math.max(0, Math.round(bottom - viewport.offsetTop - viewport.height));
      dialog.style.setProperty('--keyboard', `${covered}px`);
    });
  }
}
