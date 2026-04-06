import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { GuessWhoLanguageService } from '../../../services/guess-who-language/guess-who-language.service';
import { GuessWhoLanguageSelectorComponent } from '../../../services/guess-who-language/guess-who-language-selector.component';
import { GuessWhoHttpService } from '../../../services/http/guess-who-http.service';
import { BackgroundMusic } from '../shared/background-music';


@Component({
  selector: 'app-instruction-page',
  imports: [CommonModule, GuessWhoLanguageSelectorComponent],
  templateUrl: './instruction-page.component.html',
  styleUrl: './instruction-page.component.css'
})
export class InstructionPageComponent implements OnInit {
  languageService = inject(GuessWhoLanguageService);
  private router = inject(Router);
  playerName = '';
  sessionId = '';

  constructor(private guessWhoHttpService: GuessWhoHttpService) { }
  ngOnInit() {
    // console.log('Raw localStorage value:', localStorage.getItem('playerName')); // Add this line

    this.playerName = localStorage.getItem('playerName') || 'Player';
    this.sessionId = localStorage.getItem('sessionID') || 'sessionID';

    console.log("Player name", this.playerName);
    console.log("session id", this.sessionId);
  }

  startGame() {
    BackgroundMusic.stop();
    this.playCassetteSound();
    console.log('Starting game...');
    // Add your navigation logic here
    // For example: this.router.navigate(['/quiz']);
    localStorage.setItem('playerName', this.playerName);
    console.log('language', this.languageService.getCurrentLanguage());
    this.initSession();
  }

  initSession(): void {
    const currentLang = this.languageService.getCurrentLanguage();
    this.guessWhoHttpService.startGame(this.sessionId, currentLang).subscribe({
      next: (response: any) => {
        console.log("hei", response);
        console.log("Response locale:", response.locale); // Check what backend returns
        console.log("Response questions:", response.questions);
        // const book = this.ratingList.find(b => b.book_id === bookId);
        // if (book) {
        //   book.rating = response.rating; // Update the rating locally with the response
        // }
        this.router.navigate(['/transition'], {
          state: {
            gameData: response,
            playerName: this.playerName,
            sessionId: this.sessionId
          }
        });
      },
      error: (err: any) => {
        console.error('Error updating rating:', err);
      }
    });
  }

  getLanguageClass(): string {
    return `lang-${this.languageService.getCurrentLanguage()}`;
  }

  // playCassetteSound(): Promise<void> {
  //   return new Promise((resolve) => {
  //     const audio = new Audio('assets/audio/insert-cassette.mov');

  //     audio.addEventListener('ended', () => {
  //       resolve();
  //     }, { once: true });

  //     audio.play().catch(err => {
  //       console.error('"Button" Sound error:', err);
  //       resolve(); // Still resolve even if play fails
  //     });
  //   });
  // }
  playCassetteSound() {
    const audio = new Audio('assets/audio/insert-cassette.mp3');
    audio.play().catch(err => console.error('Sound error:', err));

  }
}