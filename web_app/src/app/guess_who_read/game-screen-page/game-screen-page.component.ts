// game-screen-page.component.ts
import { CommonModule } from '@angular/common';
import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { GuessWhoLanguageSelectorComponent } from '../../../services/guess-who-language/guess-who-language-selector.component';
import { GuessWhoLanguageService } from '../../../services/guess-who-language/guess-who-language.service';
import { Router } from '@angular/router';
import { AudioCacheService } from '../../../services/audio-cache/audio-cache.service';

interface QuizQuestion {
  qid: string;
  round_no: number;
  voice_id: 2;
  audio_relpath: string;
  choices: [];
  correct_index: number;
}

interface QuizAnswer {
  qid: string;
  selected_index: number;
  answer_time_ms: number;
}

interface PlayerStats {
  playerName: string;
  correct: number;
  totalQuestion: number;
  totalTime: number;
  totalScore: number;
}

@Component({
  selector: 'app-game-screen-page',
  imports: [CommonModule, GuessWhoLanguageSelectorComponent],
  templateUrl: './game-screen-page.component.html',
  styleUrl: './game-screen-page.component.css'
})
export class GameScreenPageComponent implements OnInit, OnDestroy {
  languageService = inject(GuessWhoLanguageService);
  private router = inject(Router);

  sessionId = '';
  playerName = '';
  countdown = 20;
  currentRound = 0; // Start from round 1
  questionStartTime = 0;
  selectedAnswer: number | null = null;
  answerSelected = false;
  bonusScore = 0;

  questions: QuizQuestion[] = [];
  currentQuestion: QuizQuestion | null = null;
  answers: QuizAnswer[] = [];
  roundTimeMs: number = 20000;
  wheelsSpinning = signal(true);

  gameStats: PlayerStats = {
    playerName: this.playerName,
    correct: 0,
    totalQuestion: 1, // Starting with question 1
    totalTime: 0,
    totalScore: 0
  };

  private countdownInterval?: any;
  private gameTimer?: any;


  ngOnInit() {
    const navigation = this.router.getCurrentNavigation();
    const state = navigation?.extras.state || history.state;

    if (!state?.gameData) {
      alert('No game data found, redirecting back to instruction. Sorry!');
      this.router.navigate(['/instructions']);
      return;
    }
    if (!state?.sessionId) {
      alert('No session Id found, redirecting back to instruction. Sorry!');
      this.router.navigate(['/instructions']);
      return;
    }
    this.questions = state.gameData.questions;
    this.sessionId = state.sessionId;
    this.playerName = state.playerName;
    console.log("session", this.sessionId);
    // this.roundTimeMs = state.gameData.round_time_ms;
    this.roundTimeMs = 20000;
    this.playerName = localStorage.getItem('playerName') || 'Player';
    this.gameStats.playerName = this.playerName;
    this.gameStats.totalQuestion = this.questions.length;

    this.countdown = Math.floor(this.roundTimeMs / 1000);
    this.loadQuestion(0);

    this.startCountdown();
    this.startGameTimer();
  }


  ngOnDestroy() {
    this.clearTimers();
    if (this.audio) {
      this.audio.pause();
      this.audio = undefined;
    }
    this.audioCacheService.cleanup();
  }

  private clearTimers() {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
    if (this.gameTimer) {
      clearInterval(this.gameTimer);
      this.gameTimer = null;
    }
  }

  private async loadQuestion(index: number) {
    console.log('Loading question index:', index, 'Total questions:', this.questions.length);

    if (index >= this.questions.length) {
      this.endGame();
      return;
    }

    this.currentQuestion = this.questions[index];
    this.currentRound = index;
    this.questionStartTime = Date.now();

    // Download and cache audio
    try {
      this.currentAudioUrl = await this.audioCacheService.getAudioUrl(
        this.currentQuestion.audio_relpath
      );
      console.log('Audio loaded:', this.currentAudioUrl);
      // Optionally auto-play the audio
      this.playAudio();
    } catch (error) {
      console.error('Failed to load audio:', error);
    }

    console.log('Loading Question:', this.currentQuestion);
  }

  startCountdown() {
    this.countdownInterval = setInterval(() => {
      this.countdown--;

      if (this.countdown <= 5 && this.countdown > 0) {
        this.playTickSound();
      }

      if (this.countdown <= 0) {
        this.playWrongSound();
        this.timeUp();
      }
    }, 1000);
  }

  startGameTimer() {
    this.gameTimer = setInterval(() => {

      this.gameStats.totalTime++;
    }, 1000);
  }

  selectAnswer(index: number) {
    if (this.answerSelected) return;

    this.selectedAnswer = index;
    this.answerSelected = true;
    this.wheelsSpinning.set(false);

    this.stopAudio();

    // Stop countdown
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }

    const answerTimeMs = Date.now() - this.questionStartTime;

    this.answers.push({
      qid: this.currentQuestion!.qid,
      selected_index: index,
      answer_time_ms: answerTimeMs
    });

    // Check if correct and update stats
    if (index === this.currentQuestion!.correct_index) {
      this.gameStats.correct++;
      this.playCorrectSound();
      this.gameStats.totalScore += 100;
      this.bonusScore = 100 - (5 * (20 - this.countdown));
      console.log("Bonus Score:", this.bonusScore);
      this.gameStats.totalScore += this.bonusScore;
      console.log("Total Score:", this.gameStats.totalScore);
    } else {
      this.playWrongSound();
    }

    // Move to next question after delay
    setTimeout(() => {
      this.nextQuestion();
    }, 1500);
  }

  timeUp() {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
    this.wheelsSpinning.set(false);
    this.stopAudio();
    if (!this.currentQuestion) return;

    this.answerSelected = true;

    const answerTimeMs = Date.now() - this.questionStartTime;
    // this.answers.push({
    //   qid: this.currentQuestion!.qid,
    //   selected_index: -1,
    //   answer_time_ms: answerTimeMs
    // });

    console.log("Tim'es up. next question");

    // No penalty for timeout - just move to next question
    setTimeout(() => {
      this.nextQuestion();
    }, 1500);
  }

  nextQuestion() {
    // Check if we just finished the 5th question
    if (this.currentRound >= this.questions.length - 1) {
      this.endGame();
      return;
    }


    // Reset for next question
    this.selectedAnswer = null;
    this.answerSelected = false;
    this.wheelsSpinning.set(true);
    this.countdown = 20;
    this.bonusScore = 0;
    this.currentRound++;

    // Start countdown again

    // Load the next question
    this.loadQuestion(this.currentRound);
    this.startCountdown();
  }

  formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  // Method to handle game end
  endGame() {
    this.clearTimers();
    console.log('Game finished!', this.gameStats);
    console.log('answer:', this.answers);
    console.log('answer:', this.sessionId);

    this.router.navigate(['/complete'], {
      state: {
        sessionId: this.sessionId,
        answers: this.answers,
        localStats: this.gameStats
      }
    });
    // Here you can navigate to results screen, show modal, etc.
    // For now, we'll just log the final stats
  }

  // Method to reset game
  resetGame() {
    this.clearTimers();
    this.countdown = 10;
    this.currentRound = 0;
    this.selectedAnswer = null;
    this.answerSelected = false;

    this.gameStats = {
      playerName: '',
      correct: 0,
      totalQuestion: 0,
      totalTime: 0,
      totalScore: 0
    };

    this.startCountdown();
    this.startGameTimer();
  }
  getLanguageClass(): string {
    return `lang-${this.languageService.getCurrentLanguage()}`;
  }

  currentAudioUrl: string = '';
  private audio?: HTMLAudioElement;

  constructor(
    private audioCacheService: AudioCacheService,
    // ... other services stay the same
  ) { }

  playAudio() {
    if (this.currentAudioUrl) {
      // Stop previous audio if playing
      if (this.audio) {
        this.audio.pause();
        this.audio.currentTime = 0;
      }

      this.audio = new Audio(this.currentAudioUrl);
      this.audio.loop = true;
      this.audio.play().catch(err => {
        console.error('Error playing audio:', err);
      });
    }
  }
  stopAudio() {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
    }
  }
  playCorrectSound() {
    const audio = new Audio('assets/audio/correct-sound-effect.mp3');
    audio.play().catch(err => console.error('Sound error:', err));
  }

  playWrongSound() {
    const audio = new Audio('assets/audio/error-sound-effect.mp3');
    audio.play().catch(err => console.error('Sound error:', err));
  }

  playTickSound() {
    const audio = new Audio('assets/audio/tick-sound-effect.wav');
    audio.play().catch(err => console.error('Sound error:', err));
  }


}