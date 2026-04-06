# View 'til Touch API - Expo Edition Frontend Guide

> Complete integration guide for Angular frontend developers working with the View 'til Touch kiosk backend API (Expo Edition).

## Table of Contents

- [Overview](#overview)
- [Authentication](#authentication)
- [Base Configuration](#base-configuration)
- [API Endpoints](#api-endpoints)
- [Game Flow Integration](#game-flow-integration)
- [Real-time Leaderboard](#real-time-leaderboard)
- [File Handling](#file-handling)
- [Error Handling](#error-handling)
- [TypeScript Interfaces](#typescript-interfaces)
- [Angular Service Examples](#angular-service-examples)
- [Best Practices](#best-practices)

---

## Overview

The View 'til Touch API (Expo Edition) provides endpoints for:

- **Guess Who Read**: Voice recognition game sessions with bulk answer submission
- **Leaderboards**: Real-time leaderboard with SSE streaming
- **Text-to-Track**: Browsing localized content items (simplified)
- **Admin Functions**: Voice and content management (admin only)

**Base URL**: `http://localhost:8080` (development) or your production API URL

### Key Changes in Expo Edition

1. **Simplified Game Flow**: Submit all answers at once instead of per-question
2. **Removed QR Generation**: Frontend handles QR code generation
3. **Simplified Text-to-Track**: No pagination, simple list format
4. **Modular Routes**: Organized into 3 main modules (guess-who-read, text-to-track, admin)

---

## Authentication

The API uses header-based authentication with shared secrets:

### Client Secret (Runtime/Kiosk)

For all game and public content endpoints:

```typescript
headers: {
  'X-Client-Secret': 'your-client-secret'
}
```

### Admin Secret (Content Management)

For admin CRUD operations:

```typescript
headers: {
  'X-Admin-Secret': 'your-admin-secret'
}
```

> ⚠️ **Security Note**: Store secrets in environment variables, never in source code.

---

## Base Configuration

### Environment Configuration

```typescript
// src/environments/environment.ts
export const environment = {
  production: false,
  apiUrl: "http://localhost:8080",
  clientSecret: "demo-client-secret-2024",
  adminSecret: "demo-admin-secret-2024", // Only for admin features
  staticBaseUrl: "http://localhost:8080/static",
};
```

### HTTP Interceptor Setup

```typescript
// src/app/interceptors/auth.interceptor.ts
import { Injectable } from "@angular/core";
import {
  HttpInterceptor,
  HttpRequest,
  HttpHandler,
} from "@angular/common/http";
import { environment } from "../environments/environment";

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler) {
    // Check if this is an admin route
    const isAdminRoute = req.url.includes("/v1/admin/");

    // Check if this is a client route requiring authentication
    const isClientRoute =
      req.url.includes("/v1/guess-who-read") ||
      req.url.includes("/v1/text-to-track") ||
      req.url.includes("/v1/leaderboard");

    const authHeaders: any = {};

    if (isAdminRoute) {
      authHeaders["X-Admin-Secret"] = environment.adminSecret;
    } else if (isClientRoute) {
      authHeaders["X-Client-Secret"] = environment.clientSecret;
    }

    // Only clone and add headers if we have auth headers to add
    if (Object.keys(authHeaders).length > 0) {
      const authReq = req.clone({
        setHeaders: authHeaders,
      });
      return next.handle(authReq);
    }

    return next.handle(req);
  }
}
```

---

## API Endpoints

### Guess Who Read Endpoints

#### 1. Create Game Session

```typescript
POST /v1/guess-who-read/session
Content-Type: application/json
X-Client-Secret: {secret}

// Request Body
{
  "player_name": "John Doe",
  "locale": "en" | "th"
}

// Response
{
  "session_id": "uuid-v4",
  "rounds": 5,
  "round_time_ms": 10000
}
```

#### 2. Start Game & Get Questions

```typescript
POST /v1/guess-who-read/{sessionId}/start
X-Client-Secret: {secret}

// Request Body: {}

// Response
{
  "locale": "en",
  "round_time_ms": 10000,
  "questions": [
    {
      "qid": "uuid-v4",
      "round_no": 1,
      "voice_id": 4,
      "audio_relpath": "audio/voice_4_v2.mp3",
      "choices": ["Choice A", "Choice B", "Choice C", "Choice D", "Choice E"],
      "correct_index": 2
    }
    // ... 4 more questions (total 5)
  ]
}
```

#### 3. Submit All Answers (New!)

```typescript
POST /v1/guess-who-read/{sessionId}/submit
Content-Type: application/json
X-Client-Secret: {secret}

// Request Body
{
  "answers": [
    {
      "qid": "question-uuid-1",
      "selected_index": 2,
      "answer_time_ms": 5432
    },
    {
      "qid": "question-uuid-2",
      "selected_index": 0,
      "answer_time_ms": 3210
    }
    // ... all 5 answers
  ]
}

// Response
{
  "score": 800,
  "correct_count": 4,
  "total_time_ms": 25430,
  "results": [
    {
      "qid": "question-uuid-1",
      "correct": true,
      "points_earned": 100
    }
    // ... results for all questions
  ]
}
```

### Leaderboard Endpoints

#### 1. Get Leaderboard

```typescript
GET /v1/leaderboard?range=today|alltime&limit=50
X-Client-Secret: {secret}

// Response
{
  "range": "today",
  "date": "2025-09-22",
  "entries": [
    {
      "rank": 1,
      "name": "Alice",
      "score": 950,
      "time_ms": 42000,
      "legacy": true // true if this player/session was ever first rank (legacy star)
    }
    // ... more entries
  ]
}
```

#### 2. Real-time Leaderboard Stream

```typescript
GET /v1/leaderboard/stream?range=today|alltime
X-Client-Secret: {secret}
Accept: text/event-stream

// Server-Sent Events
event: leaderboard
data: {
  "range": "today",
  "entries": [
    {
      "rank": 1,
      "name": "Alice",
      "score": 950,
      "time_ms": 42000,
      "legacy": true
    }
    // ...
  ]
}

event: heartbeat
data: {"timestamp":1695408000000}
```

### Text-to-Track Endpoints

#### 1. List All Items (Simplified)

```typescript
GET /v1/text-to-track/items?lang=en|th
X-Client-Secret: {secret}

// Response
{
  "language": "en",
  "items": [
    {
      "id": 1,
      "title": "Amazing Discovery",
      "image_relpath": "images/ttt_1_v1.jpg"
    },
    {
      "id": 2,
      "title": "Science Breakthrough",
      "image_relpath": "images/ttt_2_v1.jpg"
    }
    // ... all items (no pagination)
  ]
}
```

#### 2. Get Item Details

```typescript
GET /v1/text-to-track/items/{id}?lang=en|th
X-Client-Secret: {secret}

// Response
{
  "id": 1,
  "title": "Amazing Discovery",
  "description": "Full description text...",
  "image_relpath": "images/ttt_1_v1.jpg",
  "source_url": "https://example.com/source",
  "language": "en"
}
```

### Admin Endpoints

#### Voices Management

```typescript
// List all voices
GET /v1/admin/voices
X-Admin-Secret: {secret}

// Create voice
POST /v1/admin/voices
X-Admin-Secret: {secret}
Content-Type: multipart/form-data
// FormData: name_en, name_th, decoy_en_1-4, decoy_th_1-4, audio file

// Update voice
PUT /v1/admin/voices/{id}
X-Admin-Secret: {secret}
// Body: name_en, name_th, decoys, is_active

// Update voice audio
POST /v1/admin/voices/{id}/audio
X-Admin-Secret: {secret}
// FormData: audio file

// Delete voice
DELETE /v1/admin/voices/{id}
X-Admin-Secret: {secret}
```

#### Text-to-Track Management

```typescript
// Create TTT item
POST /v1/admin/ttt/items
X-Admin-Secret: {secret}
// FormData: title_en, title_th, description_en, description_th, source_url, image

// Update TTT item
PUT /v1/admin/ttt/items/{id}
X-Admin-Secret: {secret}
// Body: title_en, title_th, description_en, description_th, source_url

// Update TTT item image
POST /v1/admin/ttt/items/{id}/image
X-Admin-Secret: {secret}
// FormData: image file

// Delete TTT item
DELETE /v1/admin/ttt/items/{id}
X-Admin-Secret: {secret}

// List all TTT items
GET /v1/admin/ttt/items
X-Admin-Secret: {secret}

// Response
{
  "items": [
    {
      "item_id": 1,
      "title_en": "Revolutionary AI Discovery",
      "title_th": "การค้นพบ AI ที่ปฏิวัติวงการ",
      "description_en": "...",
      "description_th": "...",
      "source_url": "https://example.com/ai-discovery",
      "image_relpath": "images/ttt_1_v1.jpg",
      "image_version": 1,
      "created_at": "2025-09-22T10:00:00Z",
      "updated_at": "2025-09-22T10:00:00Z"
    }
    // ... more items
  ]
}
```

---

## Game Flow Integration

### Complete Game Flow Example (Expo Edition)

```typescript
@Injectable()
export class GameService {
  constructor(private http: HttpClient) {}

  async playCompleteGame(playerName: string, locale: "en" | "th") {
    // 1. Create session
    const session = await this.createSession(playerName, locale);

    // 2. Get questions
    const gameData = await this.startGame(session.session_id);

    // 3. Play through ALL questions and collect answers
    const answers = [];
    for (const question of gameData.questions) {
      const userAnswer = await this.playQuestion(question);
      answers.push({
        qid: question.qid,
        selected_index: userAnswer.selectedIndex,
        answer_time_ms: userAnswer.timeMs,
      });
    }

    // 4. Submit all answers at once (NEW!)
    const result = await this.submitAllAnswers(session.session_id, answers);

    return { session, gameData, answers, result };
  }

  private async playQuestion(question: Question) {
    // Play audio file
    await this.playAudio(question.audio_relpath);

    // Show choices and wait for user selection
    const { selectedIndex, timeMs } = await this.getUserChoice(
      question.choices
    );

    return { selectedIndex, timeMs };
  }

  private async submitAllAnswers(sessionId: string, answers: Answer[]) {
    return this.http
      .post(`/v1/guess-who-read/${sessionId}/submit`, {
        answers,
      })
      .toPromise();
  }

  private async playAudio(relpath: string): Promise<void> {
    return new Promise((resolve) => {
      const audio = new Audio(`${environment.staticBaseUrl}/${relpath}`);
      audio.onended = () => resolve();
      audio.play();
    });
  }
}
```

---

## Real-time Leaderboard

### Legacy Star (Top 1 History)

Any player/session that was ever ranked #1 in the leaderboard (today or alltime) will have a `legacy: true` attribute in their leaderboard entry. This allows the frontend to display a transparent star or other visual indicator for "legacy" top players in the top 10.

Use this to highlight players who have reached first rank at any time, even if they are no longer #1.

### SSE Implementation

```typescript
@Injectable()
export class LeaderboardService {
  private eventSource?: EventSource;

  connectToLeaderboard(
    range: "today" | "alltime"
  ): Observable<LeaderboardData> {
    return new Observable((observer) => {
      const url = `${environment.apiUrl}/v1/leaderboard/stream?range=${range}`;

      this.eventSource = new EventSource(url);

      this.eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          observer.next(data);
        } catch (error) {
          console.error("Failed to parse SSE data:", error);
        }
      };

      this.eventSource.onerror = (error) => {
        console.error("SSE connection error:", error);
        observer.error(error);
      };

      // Cleanup function
      return () => {
        if (this.eventSource) {
          this.eventSource.close();
          this.eventSource = undefined;
        }
      };
    });
  }

  disconnect() {
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = undefined;
    }
  }
}
```

### Component Usage

```typescript
@Component({
  template: `
    <div class="leaderboard">
      <h2>{{ leaderboardData?.range | titlecase }} Leaderboard</h2>
      <div *ngFor="let entry of leaderboardData?.entries" class="entry">
        <span class="rank">#{{ entry.rank }}</span>
        <span class="name">{{ entry.name }}</span>
        <span class="score">{{ entry.score }}</span>
      </div>
    </div>
  `,
})
export class LeaderboardComponent implements OnInit, OnDestroy {
  leaderboardData?: LeaderboardData;
  private subscription?: Subscription;

  constructor(private leaderboardService: LeaderboardService) {}

  ngOnInit() {
    this.subscription = this.leaderboardService
      .connectToLeaderboard("today")
      .subscribe((data) => {
        this.leaderboardData = data;
      });
  }

  ngOnDestroy() {
    this.subscription?.unsubscribe();
    this.leaderboardService.disconnect();
  }
}
```

---

## File Handling

### Audio Files

```typescript
// Audio files are served from the static endpoint
const audioUrl = `${environment.staticBaseUrl}/${audioRelpath}`;

// Example: "http://localhost:8080/static/audio/voice_4_v2.mp3"
```

### Image Files

```typescript
// Images are served similarly
const imageUrl = `${environment.staticBaseUrl}/${imageRelpath}`;

// Example: "http://localhost:8080/static/images/ttt_1_v1.jpg"
```

### Preloading Assets

```typescript
@Injectable()
export class AssetPreloaderService {
  preloadAudio(relpath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(`${environment.staticBaseUrl}/${relpath}`);
      audio.oncanplaythrough = () => resolve();
      audio.onerror = reject;
      audio.load();
    });
  }

  preloadImage(relpath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = reject;
      img.src = `${environment.staticBaseUrl}/${relpath}`;
    });
  }

  async preloadGameAssets(questions: Question[]) {
    const audioPromises = questions.map((q) =>
      this.preloadAudio(q.audio_relpath)
    );
    await Promise.all(audioPromises);
  }
}
```

---

## Error Handling

### Common Error Responses

```typescript
// 401 Unauthorized
{
  "error": "Unauthorized",
  "details": "Valid X-Client-Secret header required"
}

// 400 Bad Request
{
  "error": "Missing required fields",
  "details": "player_name and locale are required"
}

// 404 Not Found
{
  "error": "Game session not found"
}

// 429 Rate Limited
{
  "error": "Rate limit exceeded",
  "details": "Too many upload requests. Please try again later.",
  "retryAfter": 30
}
```

### Error Handler Service

```typescript
@Injectable()
export class ErrorHandlerService {
  handleApiError(error: HttpErrorResponse): string {
    if (error.error?.error) {
      return `${error.error.error}: ${error.error.details || ""}`;
    }

    switch (error.status) {
      case 401:
        return "Authentication failed. Please check your configuration.";
      case 404:
        return "Resource not found.";
      case 429:
        return "Too many requests. Please wait and try again.";
      case 500:
        return "Server error. Please try again later.";
      default:
        return "An unexpected error occurred.";
    }
  }
}
```

---

## TypeScript Interfaces

```typescript
// Game Types
export interface GameSession {
  session_id: string;
  rounds: number;
  round_time_ms: number;
}

export interface Question {
  qid: string;
  round_no: number;
  voice_id: number;
  audio_relpath: string;
  choices: string[];
  correct_index: number;
}

export interface GameData {
  locale: string;
  round_time_ms: number;
  questions: Question[];
}

export interface AnswerResponse {
  correct: boolean;
  running_score: number;
}

export interface GameResult {
  score: number;
  correct_count: number;
  total_time_ms: number;
}

// Leaderboard Types
export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  time_ms: number;
  legacy: boolean; // true if this player/session was ever first rank
}

export interface LeaderboardData {
  range: "today" | "alltime";
  date?: string;
  entries: LeaderboardEntry[];
}

// Text-to-Track Types
export interface TttItem {
  id: number;
  title: string;
  image_relpath: string;
}

export interface TttItemDetail extends TttItem {
  description: string;
  source_url: string;
  language: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

// API Response wrapper
export interface ApiResponse<T = any> {
  data?: T;
  error?: string;
  details?: string;
}
```

---

## Angular Service Examples

### Complete Game Service (Expo Edition)

```typescript
@Injectable({
  providedIn: "root",
})
export class GuessWhoReadService {
  constructor(private http: HttpClient) {}

  createSession(
    playerName: string,
    locale: "en" | "th"
  ): Observable<GameSession> {
    return this.http.post<GameSession>("/v1/guess-who-read/session", {
      player_name: playerName,
      locale,
    });
  }

  startGame(sessionId: string): Observable<GameData> {
    return this.http.post<GameData>(`/v1/game/${sessionId}/start`, {});
  }

  submitAnswer(
    sessionId: string,
    qid: string,
    selectedIndex: number,
    answerTimeMs: number
  ): Observable<AnswerResponse> {
    return this.http.post<AnswerResponse>(`/v1/game/${sessionId}/answer`, {
      qid,
      selected_index: selectedIndex,
      answer_time_ms: answerTimeMs,
    });
  }

  finishGame(sessionId: string): Observable<GameResult> {
    return this.http.post<GameResult>(`/v1/game/${sessionId}/finish`, {});
  }
}
```

### Text-to-Track Service

```typescript
@Injectable({
  providedIn: "root",
})
export class TttApiService {
  constructor(private http: HttpClient) {}

  getItems(
    page = 1,
    pageSize = 20,
    lang: "en" | "th" = "en"
  ): Observable<PaginatedResponse<TttItem>> {
    const params = new HttpParams()
      .set("page", page.toString())
      .set("pageSize", pageSize.toString())
      .set("lang", lang);

    return this.http.get<PaginatedResponse<TttItem>>("/v1/ttt/items", {
      params,
    });
  }

  getItem(id: number, lang: "en" | "th" = "en"): Observable<TttItemDetail> {
    const params = new HttpParams().set("lang", lang);
    return this.http.get<TttItemDetail>(`/v1/ttt/items/${id}`, { params });
  }

  getImageUrl(id: number): string {
    return `${environment.apiUrl}/v1/ttt/items/${id}/image`;
  }

  generateQrCode(url: string): string {
    const params = new HttpParams().set("url", url);
    return `${environment.apiUrl}/v1/qr.png?${params.toString()}`;
  }
}
```

---

## Best Practices

### 1. Error Handling

- Always implement proper error handling for HTTP requests
- Show user-friendly error messages
- Implement retry logic for network failures
- Log errors for debugging

### 2. Performance

- Preload game assets (audio files) before starting
- Implement proper loading states
- Use OnPush change detection for leaderboard components
- Cache static content when appropriate

### 3. Security

- Store API secrets in environment variables
- Never expose admin secrets in client-side code
- Validate user inputs before sending to API
- Implement proper session management

### 4. User Experience

- Provide visual feedback during API calls
- Implement proper loading states
- Handle network disconnections gracefully
- Provide offline fallbacks where possible

### 5. Testing

- Mock API services for unit tests
- Test error scenarios
- Test SSE connection handling
- Implement integration tests with actual API

### 6. Audio Handling

```typescript
// Best practice for audio playback
class AudioManager {
  private audio?: HTMLAudioElement;

  async playAudio(url: string): Promise<void> {
    this.stopAudio(); // Stop any current audio

    this.audio = new Audio(url);
    this.audio.preload = "auto";

    return new Promise((resolve, reject) => {
      this.audio!.onended = () => resolve();
      this.audio!.onerror = () => reject(new Error("Audio playback failed"));
      this.audio!.play().catch(reject);
    });
  }

  stopAudio() {
    if (this.audio) {
      this.audio.pause();
      this.audio = undefined;
    }
  }
}
```

---

## Support

- **API Documentation**: Available at `GET /v1` endpoint
- **Health Check**: `GET /healthz`
- **Static File Access**: `{baseUrl}/static/{file_path}`

For issues or questions, refer to the backend team or check the server logs.

---

_Last updated: September 22, 2025_
