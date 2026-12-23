import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { Home } from './models';

const STORAGE_KEY = 'speiseplan_onboarding_completed';

@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly visibleSubject = new BehaviorSubject<boolean>(localStorage.getItem(STORAGE_KEY) === null);
  readonly visible$ = this.visibleSubject.asObservable();
  private readonly completedSubject = new Subject<Home>();
  /** Fires when the setup has started a plan and carries the start screen that shows it. */
  readonly completed$ = this.completedSubject.asObservable();

  /** Without `home` the setup was skipped: nothing has changed, and the next time still counts as the first. */
  complete(home?: Home): void {
    if (home || this.isFirstStart()) {
      localStorage.setItem(STORAGE_KEY, home ? 'true' : 'skipped');
    }
    this.visibleSubject.next(false);
    if (home) {
      this.completedSubject.next(home);
    }
  }

  restart(): void {
    this.visibleSubject.next(true);
  }

  /** True until the setup has started a plan on this device. */
  isFirstStart(): boolean {
    return localStorage.getItem(STORAGE_KEY) !== 'true';
  }
}
