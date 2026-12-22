import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe } from '@angular/common';
import { filter, fromEvent } from 'rxjs';
import { PantryApiService } from '../../core/pantry-api.service';
import { PantryItem, PantryRemovalReason, UseSoon } from '../../core/models';
import { NotificationService } from '../../core/notification.service';
import { parseQuickAdd } from '../../core/quick-add';
import { ShoppingListOutboxService } from '../../core/shopping-list-outbox.service';
import { SnapshotCacheService } from '../../core/snapshot-cache.service';
import { injectGlide } from '../../shared/motion';
import { SwipeActionsDirective } from '../../shared/swipe-actions.directive';
import { ExpiryInfo, expiryInfo } from './expiry';
import { UseSoonCardComponent } from './use-soon-card.component';

const SNAPSHOT_KEY = 'pantry';
const UNDO_MS = 6000;

@Component({
    selector: 'app-pantry',
    templateUrl: './pantry.component.html',
    styleUrls: ['./pantry.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        FormsModule,
        DatePipe,
        DecimalPipe,
        UseSoonCardComponent,
        SwipeActionsDirective,
    ],
})
export class PantryComponent implements OnInit, OnDestroy {
  items: PantryItem[] = [];
  loading = true;
  errorMessage = '';
  successMessage = '';
  quickAddText = '';
  adding = false;
  savingItemId: number | null = null;
  useSoon: UseSoon | null = null;
  private readonly glide = injectGlide();
  /** Sent to the server only after the time for "Rückgängig" is over. */
  private removal: { item: PantryItem; reason: PantryRemovalReason; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Removed here but possibly still in an answer of the server. */
  private readonly removedIds = new Set<number>();

  constructor(
    private readonly pantryApi: PantryApiService,
    private readonly snapshots: SnapshotCacheService,
    private readonly outbox: ShoppingListOutboxService,
    private readonly notifications: NotificationService,
    private readonly destroyRef: DestroyRef,
  ) {}

  ngOnDestroy(): void {
    this.finishRemoval();
  }

  expiry(item: PantryItem): ExpiryInfo | null {
    return expiryInfo(item.expiresOn);
  }

  ngOnInit(): void {
    const snapshot = this.snapshots.read<PantryItem[]>(SNAPSHOT_KEY);
    if (snapshot) {
      this.items = snapshot;
      this.loading = false;
    }
    this.load();
    // A purchase may still be on its way when the user switches here right after shopping.
    this.outbox.booked$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    fromEvent(document, 'visibilitychange')
      .pipe(filter(() => document.hidden), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.finishRemoval());
  }

  load(): void {
    this.pantryApi.getItems().subscribe({
      next: (items) => {
        this.setItems(items.filter((item) => !this.removedIds.has(item.id)));
        this.loading = false;
      },
      error: () => {
        if (this.loading) {
          this.errorMessage = 'Der Vorratsschrank konnte nicht geladen werden.';
        }
        this.loading = false;
      },
    });
    this.loadUseSoon();
  }

  loadUseSoon(): void {
    this.pantryApi.getUseSoon().subscribe({
      next: (useSoon) => (this.useSoon = useSoon),
      error: () => (this.useSoon = null),
    });
  }

  /** Manual entry for everything that did not come through the shopping list ("2 Zwiebeln", "Reis 1 kg"). */
  addItem(): void {
    const parsed = parseQuickAdd(this.quickAddText);
    if (!parsed || this.adding) {
      return;
    }
    this.adding = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.pantryApi.addBatch([parsed]).subscribe({
      next: (created) => {
        this.adding = false;
        this.quickAddText = '';
        this.glide();
        this.setItems([...this.items, ...created]);
        this.successMessage = `${parsed.ingredientName} liegt jetzt im Vorrat.`;
        this.loadUseSoon();
      },
      error: () => {
        this.adding = false;
        this.errorMessage = 'Der Artikel konnte nicht gespeichert werden.';
      },
    });
  }

  setQuantity(item: PantryItem, value: string): void {
    const quantity = Number(value.replace(',', '.'));
    if (!(quantity > 0) || quantity === item.quantity) {
      return;
    }
    this.savingItemId = item.id;
    this.errorMessage = '';
    this.successMessage = '';
    this.pantryApi.updateQuantity(item.id, quantity).subscribe({
      next: (updated) => {
        this.setItems(this.items.map((entry) => (entry.id === updated.id ? updated : entry)));
        this.savingItemId = null;
        this.loadUseSoon();
      },
      error: () => {
        this.errorMessage = 'Die Menge konnte nicht gespeichert werden.';
        this.savingItemId = null;
      },
    });
  }

  setExpiry(item: PantryItem, value: string): void {
    const expiresOn = value || null;
    if (expiresOn === (item.expiresOn ?? null)) {
      return;
    }
    this.savingItemId = item.id;
    this.successMessage = '';
    this.pantryApi.updateExpiry(item.id, expiresOn).subscribe({
      next: (updated) => {
        this.glide();
        this.setItems(this.items.map((entry) => (entry.id === updated.id ? updated : entry)));
        this.savingItemId = null;
        this.loadUseSoon();
      },
      error: () => {
        this.errorMessage = 'Das Ablaufdatum konnte nicht gespeichert werden.';
        this.savingItemId = null;
      },
    });
  }

  purchaseAgeLabel(purchasedAt: string): string {
    const purchased = new Date(purchasedAt);
    const today = new Date();
    purchased.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    const days = Math.max(0, Math.round((today.getTime() - purchased.getTime()) / 86_400_000));
    if (days === 0) {
      return 'Heute gekauft';
    }
    if (days === 1) {
      return 'Gestern gekauft';
    }
    return `Vor ${days} Tagen gekauft`;
  }

  /** "Used up" and "thrown away" both empty the shelf, but only the latter counts as food waste. */
  remove(item: PantryItem, reason: PantryRemovalReason): void {
    this.commitRemoval();
    this.errorMessage = '';
    this.successMessage = '';
    this.removedIds.add(item.id);
    this.glide();
    this.setItems(this.items.filter((entry) => entry.id !== item.id));
    this.removal = { item, reason, timer: setTimeout(() => this.commitRemoval(), UNDO_MS) };
    this.notifications.show(
      reason === 'WASTED' ? `${item.ingredientName} als weggeworfen vermerkt.` : `${item.ingredientName} ist aufgebraucht.`,
      'success',
      UNDO_MS,
      { label: 'Rückgängig', run: () => this.undoRemoval() },
    );
  }

  private undoRemoval(): void {
    if (this.removal) {
      clearTimeout(this.removal.timer);
      this.putBack(this.removal.item);
      this.removal = null;
    }
  }

  /** Leaving the page or the app ends the time for "Rückgängig". */
  private finishRemoval(): void {
    if (this.removal) {
      this.commitRemoval();
      this.notifications.dismiss();
    }
  }

  private commitRemoval(): void {
    if (!this.removal) {
      return;
    }
    const { item, reason, timer } = this.removal;
    clearTimeout(timer);
    this.removal = null;
    this.pantryApi.deleteItem(item.id, reason).subscribe({
      next: () => {
        this.removedIds.delete(item.id);
        this.loadUseSoon();
      },
      error: () => {
        this.putBack(item);
        this.notifications.show(`${item.ingredientName} konnte nicht entfernt werden.`);
      },
    });
  }

  private putBack(item: PantryItem): void {
    this.removedIds.delete(item.id);
    this.glide();
    this.setItems([...this.items, item]);
  }

  private setItems(items: PantryItem[]): void {
    this.items = [...items].sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'));
    this.snapshots.write(SNAPSHOT_KEY, this.items);
  }
}
