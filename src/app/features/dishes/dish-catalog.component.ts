import { Component, DestroyRef, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, debounceTime, startWith, switchMap, tap } from 'rxjs';
import { DishApiService } from '../../core/dish-api.service';
import { DishCatalogEntry } from '../../core/models';
import { AuthService, AuthenticatedUser } from '../../core/auth.service';
import { SnapshotCacheService } from '../../core/snapshot-cache.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { StarRatingComponent } from '../../shared/star-rating.component';
import { DishMatchComponent } from '../../shared/dish-match.component';
import { GrowPhotoDirective } from '../../shared/grow-photo.directive';
import { injectGlide } from '../../shared/motion';

const CATALOG_SNAPSHOT = 'dishes';
const TAG_LIMIT = 12;
/** Few dishes carry them, but they are what somebody looks for who plans more than dinner. */
const SLOT_TAGS = ['frühstück', 'snack'];

@Component({
    selector: 'app-dish-catalog',
    templateUrl: './dish-catalog.component.html',
    styleUrls: ['./dish-catalog.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FormsModule, RouterLink, StarRatingComponent, DishMatchComponent, GrowPhotoDirective]
})
export class DishCatalogComponent implements OnInit {
  dishes: DishCatalogEntry[] = [];
  /** Most common tags of the whole catalog, plus breakfast and snacks. */
  tags: string[] = [];
  // Kept in the history entry, so the way back from a dish leads to the same selection.
  search: string = history.state?.filter?.search ?? '';
  tag: string = history.state?.filter?.tag ?? '';
  favoritesOnly = false;
  currentUser: AuthenticatedUser | null = null;
  loading = true;
  errorMessage = '';
  /** Set when the catalog was opened from a plan to pick a dish for it. */
  readonly targetPlanId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('plan')) || null;
  private readonly filterChanges = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);
  private readonly snapshots = inject(SnapshotCacheService);
  private readonly glide = injectGlide();
  /** Unfiltered catalog: narrows the list at once while the server is still searching. */
  private catalog: DishCatalogEntry[] = [];

  constructor(readonly dishApi: DishApiService, private readonly authService: AuthService) {}

  ngOnInit(): void {
    this.authService.getCurrentUser().subscribe({
      next: (user) => (this.currentUser = user),
      error: () => (this.currentUser = null),
    });
    // The unfiltered catalog from the last visit is shown at once.
    const snapshot = this.snapshots.read<DishCatalogEntry[]>(CATALOG_SNAPSHOT);
    if (snapshot?.length) {
      this.setCatalog(snapshot);
      this.dishes = this.matching();
    }
    // Typing fires one request after a short pause; switchMap drops stale responses.
    this.filterChanges
      .pipe(
        debounceTime(250),
        startWith(undefined),
        switchMap(() => {
          const unfiltered = !this.search.trim() && !this.tag && !this.favoritesOnly;
          this.loading = !this.catalog.length;
          return this.dishApi.search(this.search.trim(), this.tag, this.favoritesOnly).pipe(
            tap((dishes) => {
              if (unfiltered) {
                this.setCatalog(dishes);
                this.snapshots.write(CATALOG_SNAPSHOT, dishes);
              }
            }),
            catchError(() => {
              if (!this.catalog.length) {
                this.errorMessage = 'Die Gerichte konnten nicht geladen werden.';
              }
              this.loading = false;
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((dishes) => {
        this.glide();
        this.dishes = dishes;
        this.errorMessage = '';
        this.loading = false;
      });
  }

  toggleTag(tag: string): void {
    this.tag = this.tag === tag ? '' : tag;
    this.onFilterChange();
  }

  onFilterChange(): void {
    history.replaceState({ ...history.state, filter: { search: this.search, tag: this.tag } }, '');
    if (this.catalog.length && !this.favoritesOnly) {
      this.glide();
      this.dishes = this.matching();
    }
    this.filterChanges.next();
  }

  private matching(): DishCatalogEntry[] {
    const search = this.search.trim().toLowerCase();
    return this.catalog.filter((dish) =>
      dish.name.toLowerCase().includes(search) && (!this.tag || dish.tags.includes(this.tag)));
  }

  private setCatalog(dishes: DishCatalogEntry[]): void {
    this.catalog = dishes;
    const counts = new Map<string, number>();
    for (const tag of dishes.flatMap((dish) => dish.tags)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const common = [...counts].sort((a, b) => b[1] - a[1]).slice(0, TAG_LIMIT).map(([tag]) => tag);
    this.tags = [...new Set([...common, ...SLOT_TAGS.filter((tag) => counts.has(tag))])];
  }
}
