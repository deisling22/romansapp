import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { CreatorApiService } from '../../core/creator-api.service';
import { DishMatchComponent } from '../../shared/dish-match.component';
import { CreatorSummary } from '../../core/models';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map } from 'rxjs';

@Component({
    selector: 'app-creator-feed',
    templateUrl: './creator-feed.component.html',
    styleUrls: ['./creators.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [RouterLink, DishMatchComponent],
})
export class CreatorFeedComponent implements OnInit {
  private readonly motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  readonly reducedMotion = toSignal(
    fromEvent<MediaQueryListEvent>(this.motionQuery, 'change').pipe(map(event => event.matches)),
    { initialValue: this.motionQuery.matches },
  );
  creators: CreatorSummary[] = [];
  activeIndex = 0;
  loading = true;
  errorMessage = '';

  constructor(private readonly creatorApi: CreatorApiService) {}

  ngOnInit(): void {
    this.creatorApi.getCreators().subscribe({
      next: (creators) => {
        this.creators = creators;
        this.loading = false;
      },
      error: () => {
        this.errorMessage = 'Die Creator konnten nicht geladen werden.';
        this.loading = false;
      },
    });
  }

  updateActiveCreator(container: HTMLElement): void {
    this.activeIndex = Math.max(0, Math.min(this.creators.length - 1, Math.round(container.scrollTop / container.clientHeight)));
  }

  scrollToCreator(container: HTMLElement, index: number): void {
    container.scrollTo({ top: container.clientHeight * index, behavior: this.reducedMotion() ? 'instant' : 'smooth' });
  }
}