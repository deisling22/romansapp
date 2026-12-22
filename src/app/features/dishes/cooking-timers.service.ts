import { Injectable, inject, signal } from '@angular/core';
import { NotificationService } from '../../core/notification.service';

export interface CookingTimer {
  stepId: number;
  /** e.g. "Pasta mit Tomaten, Schritt 2" */
  label: string;
  endsAt: number;
}

/** Timers keep running on the next step and on other pages, and they ring when the time is up. */
@Injectable({ providedIn: 'root' })
export class CookingTimersService {
  private readonly notifications = inject(NotificationService);
  private readonly now = signal(Date.now());
  private ticker?: ReturnType<typeof setInterval>;
  private audio?: AudioContext;

  readonly timers = signal<CookingTimer[]>([]);

  start(stepId: number, label: string, seconds: number): void {
    // iOS only plays sound that was unlocked by a tap.
    this.audio ??= new AudioContext();
    void this.audio.resume();
    this.now.set(Date.now());
    this.timers.update((timers) => [
      ...timers.filter((timer) => timer.stepId !== stepId),
      { stepId, label, endsAt: Date.now() + seconds * 1000 },
    ]);
    this.ticker ??= setInterval(() => this.tick(), 500);
  }

  stop(stepId: number): void {
    this.keep((timer) => timer.stepId !== stepId);
  }

  /** Remaining time as "9:58", or null if no timer runs for this step. */
  remaining(stepId: number): string | null {
    const timer = this.timers().find((entry) => entry.stepId === stepId);
    return timer ? clock(Math.max(0, Math.ceil((timer.endsAt - this.now()) / 1000))) : null;
  }

  private tick(): void {
    // The end is a time of day, so it is still right after the phone was locked.
    const now = Date.now();
    this.now.set(now);
    const finished = this.timers().filter((timer) => timer.endsAt <= now);
    if (finished.length) {
      this.keep((timer) => timer.endsAt > now);
      this.notifications.show(`Zeit ist um: ${finished.map((timer) => timer.label).join(' und ')}`, 'info', 60_000);
      this.ring();
    }
  }

  private keep(condition: (timer: CookingTimer) => boolean): void {
    this.timers.update((timers) => timers.filter(condition));
    if (!this.timers().length) {
      clearInterval(this.ticker);
      this.ticker = undefined;
    }
  }

  private ring(): void {
    const audio = this.audio!;
    void audio.resume();
    for (let index = 0; index < 6; index++) {
      const start = audio.currentTime + index * 0.35;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = index % 2 ? 1175 : 880;
      volume.gain.setValueAtTime(0.3, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.3);
    }
    navigator.vibrate?.([300, 150, 300]);
  }
}

/** 600 -> "10:00" */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
