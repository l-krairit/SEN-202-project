import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class LeaderboardHttpService {
  private baseUrl = `${environment.apiHost}/v1/leaderboard`;

  constructor(private http: HttpClient) { }

  // GET /v1/leaderboard?range=today|alltime&limit=50
  getLeaderboard(range: 'today' | 'alltime', limit: number = 50) {
    return this.http.get(`${this.baseUrl}?range=${range}&limit=${limit}`);
  }

  // GET /v1/leaderboard/stream?range=today|alltime (Server-Sent Events)
  getLeaderboardStream(range: 'today' | 'alltime') {
    return `${this.baseUrl}/stream?range=${range}&secret=${environment.clientSecret}`;
  }
}