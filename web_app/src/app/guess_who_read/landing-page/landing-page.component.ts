import { CommonModule } from '@angular/common';
import { Component, signal, inject, OnInit } from '@angular/core';
import { GuessWhoLanguageSelectorComponent } from '../../../services/guess-who-language/guess-who-language-selector.component';
import { GuessWhoLanguageService } from '../../../services/guess-who-language/guess-who-language.service';
import { Router } from '@angular/router';
import { BackgroundMusic } from '../shared/background-music';



@Component({
  selector: 'app-landing-page',
  imports: [CommonModule, GuessWhoLanguageSelectorComponent],
  templateUrl: './landing-page.component.html',
  styleUrl: './landing-page.component.css'
})
export class LandingPageComponent {
  languageService = inject(GuessWhoLanguageService);
  private router = inject(Router);

  ngOnInit() {
    console.log("music plyaing");
    BackgroundMusic.play();
  }

  onStartGame() {
    this.playSound();
    console.log('Game starting...');
    this.router.navigate(['/name']);
  }

  getLanguageClass(): string {
    return `lang-${this.languageService.getCurrentLanguage()}`;
  }
  playSound() {
    const audio = new Audio('assets/audio/success-click.mov');
    audio.play().catch(err => console.error('Success Sound error:', err));
  }
}
