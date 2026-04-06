import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GuessWhoLanguageService } from './guess-who-language.service';

@Component({
    selector: 'app-guess-who-language-selector',
    standalone: true,
    imports: [CommonModule],
    templateUrl: './guess-who-language-selector.component.html',
    styleUrls: ['./guess-who-language-selector.component.css']
})
export class GuessWhoLanguageSelectorComponent {
    languageService = inject(GuessWhoLanguageService);

    getLanguageClass(): string {
        return `lang-${this.languageService.getCurrentLanguage()}`;
    }
}
