import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TextToTrackLanguageService } from './text-to-track-language.service';

@Component({
  selector: 'tt-language',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './text-to-track-language.component.html',
  styleUrls: ['./text-to-track-language.component.css'],
})
export class TextToTrackLanguageComponent {
  constructor(public lang: TextToTrackLanguageService) { }

  set(code: 'en' | 'th') {
    this.lang.setLanguage(code);
  }
}
