import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { PantryItem } from '../../core/models';
import { NotificationService } from '../../core/notification.service';
import { PantryApiService } from '../../core/pantry-api.service';
import { ShoppingListOutboxService } from '../../core/shopping-list-outbox.service';
import { SnapshotCacheService } from '../../core/snapshot-cache.service';
import { PantryComponent } from './pantry.component';

describe('PantryComponent removal', () => {
  const milk = { id: 1, ingredientName: 'Milch', quantity: 1, unit: 'l', purchasedAt: '2026-12-20T10:00:00Z', expiresOn: '2026-12-28' } as PantryItem;
  const rice = { id: 2, ingredientName: 'Reis', quantity: 1, unit: 'kg', purchasedAt: '2026-12-20T10:00:00Z', expiresOn: null } as PantryItem;
  let api: jasmine.SpyObj<PantryApiService>;

  function create() {
    const fixture = TestBed.createComponent(PantryComponent);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    api = jasmine.createSpyObj<PantryApiService>('PantryApiService', ['getItems', 'getUseSoon', 'deleteItem']);
    api.getItems.and.returnValue(of([milk, rice]));
    api.getUseSoon.and.returnValue(NEVER);
    api.deleteItem.and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      imports: [PantryComponent],
      providers: [
        { provide: PantryApiService, useValue: api },
        { provide: ShoppingListOutboxService, useValue: { booked$: NEVER } },
        { provide: SnapshotCacheService, useValue: { read: () => null, write: () => undefined } },
      ],
    });
  });

  it('hides the item at once, but "Rückgängig" brings it back without telling the server', fakeAsync(() => {
    const component = create().componentInstance;
    component.remove(milk, 'WASTED');
    expect(component.items).toEqual([rice]);

    TestBed.inject(NotificationService).runAction();
    tick(10_000);
    expect(component.items).toEqual([milk, rice]);
    expect(api.deleteItem).not.toHaveBeenCalled();
  }));

  it('saves the removal when the time for undo is over', fakeAsync(() => {
    create().componentInstance.remove(milk, 'USED');
    tick(6000);
    expect(api.deleteItem).toHaveBeenCalledOnceWith(1, 'USED');
  }));

  it('saves the removal immediately when the page is left', fakeAsync(() => {
    const fixture = create();
    fixture.componentInstance.remove(milk, 'USED');
    fixture.destroy();
    expect(api.deleteItem).toHaveBeenCalledOnceWith(1, 'USED');
    tick(6000);
    expect(api.deleteItem).toHaveBeenCalledTimes(1);
  }));

  it('puts the item back when the server refuses', fakeAsync(() => {
    api.deleteItem.and.returnValue(throwError(() => new Error('Server unavailable')));
    const component = create().componentInstance;
    component.remove(milk, 'USED');
    tick(6000);
    expect(component.items).toEqual([milk, rice]);
    tick(5000);
  }));
});
