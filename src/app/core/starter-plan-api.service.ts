import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { MealPlan, StarterPlans } from './models';

@Injectable({ providedIn: 'root' })
export class StarterPlanApiService {
  private readonly url = `${environment.apiUrl}/starter-plans`;

  constructor(private readonly http: HttpClient) {}

  getStarterPlans(tags: string[]): Observable<StarterPlans> {
    return this.http.get<StarterPlans>(this.url, { params: new HttpParams().set('tags', tags.join(',')) });
  }

  /** The new plan becomes the only active one; the previous plans stay in the list. */
  create(name: string, dishIds: number[], sourcePlanId: number | null): Observable<MealPlan> {
    return this.http.post<MealPlan>(this.url, { name, dishIds, sourcePlanId });
  }
}
