import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class GuessWhoHttpService {
  private baseUrl = `${environment.apiHost}/v1/guess-who-read`;

  constructor(private http: HttpClient) { }

  // POST /v1/guess-who-read/session
  createSession(player_name: string, locale: string) {
    return this.http.post(`${this.baseUrl}/session`, { player_name, locale });
  }

  // POST /v1/guess-who-read/:sessionId/start
  startGame(sessionId: string, locale: string) {
    console.log('HTTP Service sending:', { locale }); // Ad
    return this.http.post(`${this.baseUrl}/${sessionId}/start`, { locale });
  }

  // POST /v1/guess-who-read/:sessionId/submit
  submitAnswers(sessionId: string, answers: Array<{ qid: string, selected_index: number, answer_time_ms: number }>) {
    return this.http.post(`${this.baseUrl}/${sessionId}/submit`, { answers });
  }
}