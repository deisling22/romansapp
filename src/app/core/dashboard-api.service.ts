import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { DashboardData, Home, MealSlot, Snack, WeekNutrition } from './models';

/** A planned meal names its entry, everything else its dish; a new snack brings its values along. */
export interface MealLogRequest {
  planEntryId?: number;
  dishId?: number;
  snack?: { name: string; calories: number; protein: number };
  mealSlot: MealSlot;
  leftovers?: boolean;
  portions: number;
  eatenAt: string;
}

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly apiUrl = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  /** Plan, figures and "use soon" in one round trip. */
  getHome(days = 7): Observable<Home> {
    return this.http.get<Home>(`${this.apiUrl}/home`, { params: { days } });
  }

  getDashboard(): Observable<DashboardData> {
    return this.http.get<DashboardData>(`${this.apiUrl}/dashboard`);
  }

  getWeek(): Observable<WeekNutrition> {
    return this.http.get<WeekNutrition>(`${this.apiUrl}/dashboard/week`);
  }

  /** Books what was eaten; may be repeated with the same id, which then only changes the portions. */
  logMeal(id: string, meal: MealLogRequest): Observable<Home> {
    return this.http.put<Home>(`${this.apiUrl}/meal-log/${id}`, meal, { params: { view: 'home' } });
  }

  takeMealBack(id: string): Observable<Home> {
    return this.http.delete<Home>(`${this.apiUrl}/meal-log/${id}`, { params: { view: 'home' } });
  }

  searchSnacks(search: string): Observable<Snack[]> {
    return this.http.get<Snack[]>(`${this.apiUrl}/snacks`, { params: { search } });
  }

  /** Ticks the entry off and returns the fresh start screen in the same round trip. */
  markCookedForHome(planEntryId: number): Observable<Home> {
    return this.http.patch<Home>(`${this.apiUrl}/plan-entries/${planEntryId}/cook`, {}, { params: { view: 'home' } });
  }

  markCooked(planEntryId: number): Observable<DashboardData> {
    return this.http.patch<DashboardData>(`${this.apiUrl}/plan-entries/${planEntryId}/cook`, {});
  }
}
