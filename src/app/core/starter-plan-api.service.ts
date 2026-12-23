import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Home, StarterKit, StarterSelection } from './models';

@Injectable({ providedIn: 'root' })
export class StarterPlanApiService {
  private readonly url = `${environment.apiUrl}/starter-plans`;

  constructor(private readonly http: HttpClient) {}

  getKit(): Observable<StarterKit> {
    return this.http.get<StarterKit>(this.url);
  }

  /** The new plan becomes the only active one; the answer is the start screen that already shows it. */
  create(selection: StarterSelection): Observable<Home> {
    return this.http.post<Home>(this.url, selection);
  }
}
