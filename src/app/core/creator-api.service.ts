import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CreatorDetail, CreatorSummary, Dish, MealPlan } from './models';

const demoAvatars = new Map([
  ['leasofenkueche', '1544005313-94ddf0286df2'], ['noahmealprep', '1507003211169-0a1dd7228f2d'],
  ['sofiasmediterran', '1548142813-c348350df52b'], ['emilkochtgruen', '1506794778202-cad84cf45f1d'],
  ['ninasfamilienzeit', '1531123897727-8f129e1688ce'], ['miasfamilienkueche', '1494790108377-be9c29b29330'],
  ['jonaskochtfix', '1500648767791-00dcc994a43e'], ['familientisch', '1534528741775-53994a69daeb'],
  ['gigaroman', 'assets/creators/giga-roman.svg'],
]);

function withDemoPhotos<Creator extends CreatorSummary | CreatorDetail>(creator: Creator): Creator {
  const original = demoAvatars.get(creator.handle);
  if (!original || (creator.avatarUrl !== original && creator.avatarUrl !== `https://images.unsplash.com/photo-${original}?auto=format&fit=crop&w=300&q=85`)) return creator;
  const base = `assets/creators/${creator.handle}`;
  const cover = `${base}-cover.webp`;
  if ('reelImageUrl' in creator) {
    const demoCover = creator.reelImageUrl === original || /^https:\/\/images\.unsplash\.com\/photo-[\da-f-]+\?auto=format&fit=crop&w=1000&q=85$/.test(creator.reelImageUrl);
    return { ...creator, avatarUrl: `${base}.webp`, reelImageUrl: demoCover ? cover : creator.reelImageUrl };
  }
  return { ...creator, avatarUrl: `${base}.webp`, coverUrl: cover };
}

@Injectable({ providedIn: 'root' })
export class CreatorApiService {
  private readonly apiUrl = environment.apiUrl;

  constructor(private readonly http: HttpClient) {}

  getCreators(): Observable<CreatorSummary[]> {
    return this.http.get<CreatorSummary[]>(`${this.apiUrl}/creators`).pipe(map(creators => creators.map(withDemoPhotos)));
  }

  getCreator(creatorId: number): Observable<CreatorDetail> {
    return this.http.get<CreatorDetail>(`${this.apiUrl}/creators/${creatorId}`).pipe(map(withDemoPhotos));
  }

  getPlanDishes(creatorId: number, planId: number): Observable<Dish[]> {
    return this.http.get<Dish[]>(`${this.apiUrl}/creators/${creatorId}/plans/${planId}/dishes`);
  }

  copyPlan(creatorId: number, planId: number): Observable<MealPlan> {
    return this.http.post<MealPlan>(`${this.apiUrl}/creators/${creatorId}/plans/${planId}/copy`, {});
  }

  getSubscription(creatorId: number): Observable<{ subscribed: boolean }> {
    return this.http.get<{ subscribed: boolean }>(`${this.apiUrl}/creator-subscriptions/${creatorId}`);
  }

  subscribe(creatorId: number): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/creator-subscriptions/${creatorId}`, {});
  }

  unsubscribe(creatorId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/creator-subscriptions/${creatorId}`);
  }

  pollNotifications(): Observable<Array<{
    creatorId: number;
    creatorName: string;
    newPlanCount: number;
    newDishCount: number;
  }>> {
    return this.http.get<Array<{
      creatorId: number;
      creatorName: string;
      newPlanCount: number;
      newDishCount: number;
    }>>(`${this.apiUrl}/creator-subscriptions/notifications`);
  }
}