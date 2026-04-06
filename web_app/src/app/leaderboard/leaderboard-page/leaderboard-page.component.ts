// leaderboard-page.component.ts
import { Component, inject, OnInit, OnDestroy, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { LeaderboardHttpService } from '../../../services/http/leaderboard-http.service';
import { environment } from '../../../environments/environment';

interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  time_ms: number;
  legacy: boolean;
}

@Component({
  selector: 'app-leaderboard-page',
  imports: [CommonModule],
  templateUrl: './leaderboard-page.component.html',
  styleUrl: './leaderboard-page.component.css'
})

// leaderboard-page.component.ts
export class LeaderboardPageComponent implements OnInit, OnDestroy {
  private ngZone = inject(NgZone);
  private router = inject(Router);

  private eventSource?: EventSource;
  private countdownTimer?: any;
  private tapLock = false;

  currentView: 'today' | 'alltime' = 'today';
  leaderboardData: LeaderboardEntry[] = [];

  constructor(private leadershipHttpService: LeaderboardHttpService) { }

  ngOnInit() {
    this.loadLeaderboard('today');
    this.setupRealtimeStream('today');
    this.startCountdownTimer();
  }

  ngOnDestroy() {
    if (this.eventSource) {
      this.eventSource.close();
    }
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
    }
  }

  startCountdownTimer() {
    this.countdownTimer = setInterval(() => {
      this.router.navigate(['/countdown']);
    }, 30000);
  }

  goToCountdown() {
    if (this.tapLock) return;
    this.tapLock = true;
    if (this.eventSource) this.eventSource.close();
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.router.navigate(['/countdown']);
    setTimeout(() => (this.tapLock = false), 300);
  }

  loadLeaderboard(range: 'today' | 'alltime') {
    this.leadershipHttpService.getLeaderboard(range, 10).subscribe({
      next: (response: any) => {
        this.leaderboardData = response.entries;
      },
      error: (err: any) => {
        console.error('Error loading leaderboard:', err);
      }
    });
  }
  setupRealtimeStream(range: 'today' | 'alltime') {
    if (this.eventSource) {
      this.eventSource.close();
    }

    const url = `${environment.apiHost}/v1/leaderboard/stream?range=${range}`;

    this.ngZone.runOutsideAngular(() => {
      this.eventSource = new EventSource(url);

      this.eventSource.addEventListener('leaderboard', (event: any) => {
        this.ngZone.run(() => {
          try {
            const data = JSON.parse(event.data);
            this.leaderboardData = data.entries;
          } catch (e) {
            console.error('Error parsing leaderboard data:', e);
          }
        });
      });

      this.eventSource.onerror = (error) => {
        console.error('SSE error:', error);
      };
    });
  }


  switchView(view: 'today' | 'alltime') {
    this.currentView = view;
    this.loadLeaderboard(view);
    this.setupRealtimeStream(view);
  }
}