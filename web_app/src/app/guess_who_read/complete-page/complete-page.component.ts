import { CommonModule } from '@angular/common';
import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { GuessWhoLanguageSelectorComponent } from '../../../services/guess-who-language/guess-who-language-selector.component';
import { GuessWhoLanguageService } from '../../../services/guess-who-language/guess-who-language.service';
import { Router } from '@angular/router';
import { GuessWhoHttpService } from '../../../services/http/guess-who-http.service';
import { BackgroundMusic } from '../shared/background-music';

interface PlayerStats {
  playerName: string;
  correct: number;
  totalQuestion: number;
  totalTime: number;
  totalScore: number;
}

interface QuizAnswer {
  qid: string;
  selected_index: number;
  answer_time_ms: number;
}

@Component({
  selector: 'app-complete-page',
  imports: [CommonModule, GuessWhoLanguageSelectorComponent],
  templateUrl: './complete-page.component.html',
  styleUrl: './complete-page.component.css'
})
export class CompletePageComponent implements OnInit, OnDestroy {
  languageService = inject(GuessWhoLanguageService);
  private router = inject(Router);
  answers: QuizAnswer[] = [];
  sessionId = '';
  gameResults: PlayerStats | null = null;
  countdown = 5;
  private countdownTimer?: any;


  constructor(private guessWhoHttpService: GuessWhoHttpService) { }

  ngOnInit() {
    this.playSound();
    BackgroundMusic.play();
    const navigation = this.router.getCurrentNavigation();
    const state = navigation?.extras.state || history.state;

    if (!state?.answers) {
      alert('No answer data found, redirecting back to instruction. Sorry!');
      this.router.navigate(['/instructions']);
      return;
    }

    if (!state?.localStats) {
      alert('No answer data found, redirecting back to instruction. Sorry!');
      this.router.navigate(['/instructions']);
      return;
    }

    if (!state?.sessionId) {
      alert('No sessionId data found, redirecting back to instruction. Sorry!');
      this.router.navigate(['/instructions']);
      return;
    }

    this.sessionId = state.sessionId;
    console.log("complete-session", this.sessionId);

    this.answers = state.answers;
    console.log("complete-answer", this.answers);
    this.gameResults = state.localStats;
    this.initSession();
    this.startCountdown();
  }

  ngOnDestroy() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
    }
  }
  private startCountdown() {
    this.countdownTimer = setInterval(() => {
      this.countdown--;
      if (this.countdown <= 0) {
        this.returnToMain();
      }
    }, 1000);
  }

  private returnToMain() {
    // Clean up localStorage for new game
    this.cleanupForNewGame();

    // Navigate back to main/enter-name page
    this.router.navigate(['/landing']);
  }

  private cleanupForNewGame() {
    // Clear game results (no longer needed)
    localStorage.removeItem('gameResults');

    // Decision: Clear player name or keep it?
    // Option A: Clear name (player re-enters for new game)
    localStorage.removeItem('playerName');

    // Option B: Keep name (same player, new game)
    // Leave playerName in localStorage
  }

  formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}m ${secs.toString().padStart(2, '0')}s`;
  }
  getLanguageClass(): string {
    return `lang-${this.languageService.getCurrentLanguage()}`;
  }

  initSession(): void {
    this.guessWhoHttpService.submitAnswers(this.sessionId, this.answers).subscribe({
      next: (response: any) => {
        console.log("hi", response);
        this.gameResults!.totalScore = response.score;
        this.gameResults!.correct = response.correct_count;
        console.log("complete-answer", this.gameResults!.totalScore);

      },
      error: (err: any) => {
        console.error('Error updating rating:', err);
      }
    });
  }
  playSound() {
    const audio = new Audio('assets/audio/ending-cassette.mp3');
    audio.play().catch(err => console.error('Final Sound error:', err));
  }
}
