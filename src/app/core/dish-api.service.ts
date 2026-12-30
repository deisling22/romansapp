import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  DishAvailability,
  DishCatalogEntry,
  DishDetail,
  DishIngredientEntry,
  DishRatingSummary,
  Ingredient,
  PrepStep,
  ShoppingListItem,
} from './models';
import { toAbsoluteImageUrl } from './image-url';

export interface NutritionUpdate {
  carbsGrams: number | null;
  fatGrams: number | null;
  vitaminAMcg: number | null;
  vitaminCMg: number | null;
  vitaminDMcg: number | null;
  vitaminKMcg: number | null;
  vitaminB12Mcg: number | null;
  folateMcg: number | null;
  /** Only for dishes without ingredients; otherwise both are computed. */
  calories?: number | null;
  proteinGrams?: number | null;
}

export interface DishDetailsUpdate {
  description: string | null;
  prepMinutes: number | null;
  servings: number;
  tags: string[];
}

@Injectable({ providedIn: 'root' })
export class DishApiService {
  private readonly apiUrl = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  search(search: string, tag: string, favoritesOnly = false): Observable<DishCatalogEntry[]> {
    let params = new HttpParams();
    if (search) {
      params = params.set('search', search);
    }
    if (tag) {
      params = params.set('tag', tag);
    }
    if (favoritesOnly) {
      params = params.set('favorites', true);
    }
    return this.http.get<DishCatalogEntry[]>(`${this.apiUrl}/dishes`, { params });
  }

  getDish(dishId: number): Observable<DishDetail> {
    return this.http.get<DishDetail>(`${this.apiUrl}/dishes/${dishId}`);
  }

  /** Stock check against pantry and shopping list, independent of spelling and units. */
  getAvailability(dishId: number, servings: number): Observable<DishAvailability> {
    return this.http.get<DishAvailability>(`${this.apiUrl}/dishes/${dishId}/availability`, {
      params: new HttpParams().set('servings', servings),
    });
  }

  /** Without servings the household's usual portions are used. */
  addMissingToShoppingList(dishId: number, servings?: number): Observable<ShoppingListItem[]> {
    return this.http.post<ShoppingListItem[]>(`${this.apiUrl}/dishes/${dishId}/missing-to-shopping-list`, {}, {
      params: servings ? new HttpParams().set('servings', servings) : undefined,
    });
  }

  /** Cooks the dish: ticks off today's plan entry if it is due, otherwise logs a spontaneous meal. */
  cook(dishId: number, servings?: number): Observable<{ dishId: number; planEntryId: number | null }> {
    return this.http.post<{ dishId: number; planEntryId: number | null }>(
      `${this.apiUrl}/dishes/${dishId}/cook`,
      servings ? { servings } : {},
    );
  }

  rateDish(dishId: number, stars: number): Observable<DishRatingSummary> {
    return this.http.post<DishRatingSummary>(`${this.apiUrl}/dishes/${dishId}/ratings`, { stars });
  }

  setFavorite(dishId: number, favorite: boolean): Observable<{ favorite: boolean }> {
    return this.http.put<{ favorite: boolean }>(`${this.apiUrl}/dishes/${dishId}/favorite`, { favorite });
  }

  updateNutrition(dishId: number, nutrition: NutritionUpdate): Observable<NutritionUpdate> {
    return this.http.put<NutritionUpdate>(`${this.apiUrl}/dishes/${dishId}/nutrition`, nutrition);
  }

  updateDetails(dishId: number, details: DishDetailsUpdate): Observable<DishDetailsUpdate> {
    return this.http.put<DishDetailsUpdate>(`${this.apiUrl}/dishes/${dishId}/details`, details);
  }

  updateCost(dishId: number, costEur: number | null): Observable<{ costEur: number | null }> {
    return this.http.put<{ costEur: number | null }>(`${this.apiUrl}/dishes/${dishId}/cost`, { costEur });
  }

  updateAdvancePrep(dishId: number, note: string | null): Observable<{ note: string | null }> {
    return this.http.put<{ note: string | null }>(`${this.apiUrl}/dishes/${dishId}/advance-prep`, { note });
  }

  addImage(dishId: number, image: File): Observable<{ imageUrl: string }> {
    const formData = new FormData();
    formData.append('image', image);
    return this.http.post<{ imageUrl: string }>(`${this.apiUrl}/dishes/${dishId}/images`, formData);
  }

  addStep(dishId: number, text: string, timerSeconds: number | null): Observable<PrepStep> {
    return this.http.post<PrepStep>(`${this.apiUrl}/dishes/${dishId}/steps`, { text, timerSeconds });
  }

  addIngredient(dishId: number, ingredientId: number, quantityGrams: number): Observable<DishIngredientEntry> {
    return this.http.post<DishIngredientEntry>(`${this.apiUrl}/dishes/${dishId}/ingredients`, {
      ingredientId,
      quantityGrams,
    });
  }

  getIngredients(): Observable<Ingredient[]> {
    return this.http.get<Ingredient[]>(`${this.apiUrl}/ingredients`);
  }

  createIngredient(
    name: string,
    kcalPer100: number,
    proteinPer100: number,
    unit: string,
  ): Observable<Ingredient> {
    return this.http.post<Ingredient>(`${this.apiUrl}/ingredients`, { name, kcalPer100, proteinPer100, unit });
  }

  imageUrl(path: string, name?: string): string {
    return toAbsoluteImageUrl(path, name);
  }
}
