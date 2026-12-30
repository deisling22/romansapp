import { Injectable, inject, signal } from '@angular/core';
import { SnapshotCacheService } from '../../core/snapshot-cache.service';
import { DayNotes, emptyNotes } from './day';

const NOTES = 'day-notes';

/** Outlives the start screen, because "Rückgängig" can still be tapped on the next one. */
@Injectable({ providedIn: 'root' })
export class DayNotesService {
  private readonly snapshots = inject(SnapshotCacheService);
  private readonly stored = signal(this.snapshots.read<DayNotes>(NOTES));

  constructor() {
    this.snapshots.cleared$.subscribe(() => this.stored.set(null));
  }

  of(date: string): DayNotes {
    const notes = this.stored();
    return notes?.date === date ? notes : emptyNotes(date);
  }

  save(notes: DayNotes): void {
    this.stored.set(notes);
    this.snapshots.write(NOTES, notes);
  }
}
