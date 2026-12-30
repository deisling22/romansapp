import { ChangeDetectionStrategy, Component, computed, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, of, switchMap } from 'rxjs';
import { DashboardApiService } from '../../core/dashboard-api.service';
import { toAbsoluteImageUrl } from '../../core/image-url';
import { Snack } from '../../core/models';
import { roundUp } from '../../core/round-up';
import { BottomSheetComponent } from '../../shared/bottom-sheet.component';
import { byFit } from './day';

const SEARCH_DELAY_MS = 250;

/** One tap for a known snack; only something new needs its values. */
@Component({
  selector: 'app-snack-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheetComponent, FormsModule],
  templateUrl: './snack-sheet.component.html',
  styleUrl: './snack-sheet.component.scss',
})
export class SnackSheetComponent {
  /** What is usually eaten between meals; works without a connection. */
  readonly snacks = input<Snack[]>([]);
  /** Grams of protein the day still lacks. */
  readonly gap = input(0);
  readonly chosen = output<{ snack: Snack; later: boolean }>();
  readonly closed = output<void>();

  readonly imageUrl = toAbsoluteImageUrl;
  readonly roundUp = roundUp;
  readonly later = signal(false);
  readonly query = signal('');
  readonly creating = signal(false);
  calories: number | null = null;
  protein: number | null = null;

  private readonly sheet = viewChild.required(BottomSheetComponent);
  private readonly found = signal<Snack[]>([]);
  readonly name = computed(() => this.query().trim());
  readonly results = computed(() => {
    const text = this.name().toLowerCase();
    if (!text) {
      return byFit(this.snacks(), this.gap());
    }
    const known = new Set(this.snacks().map(({ dishId }) => dishId));
    return [...this.snacks(), ...this.found().filter(({ dishId }) => !known.has(dishId))]
      .filter((snack) => snack.name.toLowerCase().includes(text));
  });
  readonly isKnown = computed(() =>
    this.results().some((snack) => snack.name.toLowerCase() === this.name().toLowerCase()));

  constructor(api: DashboardApiService) {
    toObservable(this.name).pipe(
      debounceTime(SEARCH_DELAY_MS),
      switchMap((text) => (text ? api.searchSnacks(text).pipe(catchError(() => of([]))) : of([]))),
      takeUntilDestroyed(),
    ).subscribe((snacks) => this.found.set(snacks));
  }

  search(text: string): void {
    this.query.set(text);
    this.creating.set(false);
  }

  choose(snack: Snack): void {
    this.sheet().close();
    this.chosen.emit({ snack, later: this.later() });
  }

  create(): void {
    if (this.calories === null || this.protein === null || this.calories < 0 || this.protein < 0) {
      return;
    }
    this.choose({ dishId: 0, name: this.name(), imageUrl: '', calories: this.calories, protein: this.protein });
  }
}
