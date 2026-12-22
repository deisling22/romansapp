import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { NotificationService } from '../../core/notification.service';
import { CookingTimersService, clock } from './cooking-timers.service';

describe('CookingTimersService', () => {
  it('runs several timers at once and announces each one when its time is up', fakeAsync(() => {
    const show = spyOn(TestBed.inject(NotificationService), 'show');
    const service = TestBed.inject(CookingTimersService);
    service.start(1, 'Pasta, Schritt 1', 600);
    service.start(2, 'Pasta, Schritt 2', 60);
    expect(service.remaining(1)).toBe('10:00');

    tick(60_500);
    expect(show).toHaveBeenCalledOnceWith('Zeit ist um: Pasta, Schritt 2', 'info', 60_000);
    expect(service.remaining(2)).toBeNull();
    expect(service.remaining(1)).toBe('9:00');

    service.stop(1);
    tick(600_000);
    expect(show).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('formats seconds as minutes and seconds', () => {
    expect([5, 90, 600].map(clock)).toEqual(['0:05', '1:30', '10:00']);
  });
});
