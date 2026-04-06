import { Component, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GuessWhoLanguageSelectorComponent } from '../../../services/guess-who-language/guess-who-language-selector.component';
import { GuessWhoLanguageService } from '../../../services/guess-who-language/guess-who-language.service';
import { Router } from '@angular/router';
import { GuessWhoHttpService } from '../../../services/http/guess-who-http.service';


@Component({
  selector: 'app-enter-name-page',
  imports: [CommonModule, GuessWhoLanguageSelectorComponent],
  templateUrl: './enter-name-page.component.html',
  styleUrl: './enter-name-page.component.css'
})
export class EnterNamePageComponent {
  languageService = inject(GuessWhoLanguageService);
  private router = inject(Router);

  currentName = signal('');
  isLowercase = signal(false);
  max_name_length = 12;


  alphabet_1 = [
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'
  ];
  alphabet_2 = [
    'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'
  ];

  constructor(private guessWhoHttpService: GuessWhoHttpService) {

  }

  selectLetter(letter: string) {
    if (this.currentName().length >= this.max_name_length) {
      console.log('Character limit reached');
      return; // Don't add more characters
    }
    this.playKeyboardSound();
    console.log('Letter clicked:', letter);
    const displayLetter = this.isLowercase() ? letter.toLowerCase() : letter;
    this.currentName.update(current => current + displayLetter);
    console.log('Current name:', this.currentName)
  }

  deleteLetter() {
    this.playKeyboardSpecialSound();

    const current = this.currentName();
    if (current.length > 0) {
      const newAnswer = current.slice(0, -1);
      this.currentName.set(newAnswer);
    }
  }

  addSpace() {
    if (this.currentName().length >= this.max_name_length) {
      console.log('Character limit reached');
      return; // Don't add space
    }
    this.playKeyboardSpecialSound();
    this.currentName.update(current => current + ' ');
  }

  toggleCase() {
    this.playKeyboardSpecialSound();
    this.isLowercase.update(lowercase => !lowercase);
  }

  confirmAnswer() {
    this.playButtonSound();

    console.log('Confirmed answer:', this.currentName());
    localStorage.setItem('playerName', this.currentName().trim());
    this.initSession();
  }


  getDisplayName(): string {
    return this.currentName() || '';
  }

  getLetterKeyboard(letter: string): string {
    return this.isLowercase() ? letter.toLowerCase() : letter;
  }

  getCharacterCount(): string {
    return `${this.currentName().length}/${this.max_name_length}`;
  }

  getLanguageClass(): string {
    return `lang-${this.languageService.getCurrentLanguage()}`;
  }

  initSession(): void {
    this.guessWhoHttpService.createSession(this.currentName(), this.languageService.getCurrentLanguage()).subscribe({
      next: (response: any) => {
        // const book = this.ratingList.find(b => b.book_id === bookId);
        // if (book) {
        //   book.rating = response.rating; // Update the rating locally with the response
        // }
        console.log('Rating updated:', response);
        console.log('session_id:', response.session_id);
        localStorage.setItem('sessionID', response.session_id.trim());
        this.router.navigate(['/instructions']);
      },
      error: (err: any) => {
        console.error('Error updating rating:', err);
        alert!('Please Enter Your Name!');
      }
    });
  }
  playButtonSound() {
    const audio = new Audio('assets/audio/success-click.mov');
    audio.play().catch(err => console.error('"Button" Sound error:', err));
  }
  playKeyboardSound() {
    const audio = new Audio('assets/audio/keyboard1.mov');
    audio.play().catch(err => console.error('Keyboard1 Sound error:', err));
  }
  playKeyboardSpecialSound() {
    const audio = new Audio('assets/audio/keyboard2.mov');
    audio.play().catch(err => console.error('Keyboard2 Sound error:', err));
  }
}
