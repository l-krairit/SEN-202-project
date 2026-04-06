import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

@Component({
  selector: 'app-countdown-page',
  imports: [CommonModule],
  templateUrl: './countdown-page.component.html',
  styleUrl: './countdown-page.component.css'
})
export class CountdownPageComponent implements OnInit, OnDestroy {
  hours: string = '00';
  minutes: string = '00';
  seconds: string = '00';

  private countdownInterval?: any;
  private displayTimer?: any;
  private tapLock = false;

  constructor(private router: Router) { }

  ngOnInit() {
    this.updateCountdown();
    this.startCountdown();
    this.startDisplayTimer();
  }

  ngOnDestroy() {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
    }
    if (this.displayTimer) {
      clearTimeout(this.displayTimer);
    }
  }

  startCountdown() {
    this.countdownInterval = setInterval(() => {
      this.updateCountdown();
    }, 1000);
  }

  goToLeaderboard() {
    if (this.tapLock) return;
    this.tapLock = true;
    if (this.countdownInterval) clearInterval(this.countdownInterval);
    if (this.displayTimer) clearTimeout(this.displayTimer);
    this.router.navigate(['/leaderboard']);
    setTimeout(() => (this.tapLock = false), 300);
  }

  startDisplayTimer() {
    this.displayTimer = setTimeout(() => {
      this.router.navigate(['/leaderboard']);
    }, 10000);
  }

  updateCountdown() {
    const now = new Date();

    const target = new Date();
    target.setHours(19, 0, 0, 0);

    if (now >= target) {
      target.setDate(target.getDate() + 1);
    }

    const diff = target.getTime() - now.getTime();

    const totalSeconds = Math.floor(diff / 1000);
    const hh = Math.floor(totalSeconds / 3600);
    const mm = Math.floor((totalSeconds % 3600) / 60);
    const ss = totalSeconds % 60;

    this.hours = hh.toString().padStart(2, '0');
    this.minutes = mm.toString().padStart(2, '0');
    this.seconds = ss.toString().padStart(2, '0');

  }
}
