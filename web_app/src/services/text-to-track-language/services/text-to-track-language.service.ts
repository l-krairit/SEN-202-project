import { Injectable, Inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DOCUMENT } from '@angular/common';

export type TtLanguage = 'en' | 'th';

const STORAGE_KEY = 'tt.lang';

const TRANSLATIONS: Record<TtLanguage, Record<string, string>> = {
    en: {
        english: 'English',
        thai: 'Thai',
        page: 'Page',
        back: 'Back',
        link: 'Link to Source',
    },
    th: {
        english: 'อังกฤษ',
        thai: 'ไทย',
        page: 'หน้า',
        back: 'ย้อนกลับ',
        link: 'ลิงค์ไปเว็บไซต์',
    },
};

@Injectable({ providedIn: 'root' })
export class TextToTrackLanguageService {
    private readonly _lang$ = new BehaviorSubject<TtLanguage>(this.loadInitial());
    readonly lang$ = this._lang$.asObservable();

    constructor(@Inject(DOCUMENT) private doc: Document) {
        this.applyHtmlLang(this._lang$.value);
    }

    get lang(): TtLanguage {
        return this._lang$.value;
    }

    get texts(): Record<string, string> {
        return TRANSLATIONS[this.lang];
    }

    setLanguage(lang: TtLanguage): void {
        if (lang === this._lang$.value) return;
        this._lang$.next(lang);
        localStorage.setItem(STORAGE_KEY, lang);
        this.applyHtmlLang(lang);
    }

    toggle(): void {
        this.setLanguage(this.lang === 'en' ? 'th' : 'en');
    }

    t(key: string): string {
        return TRANSLATIONS[this.lang][key] ?? key;
    }

    private loadInitial(): TtLanguage {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved === 'th' || saved === 'en' ? saved : 'en';
    }

    private applyHtmlLang(lang: TtLanguage) {
        this.doc.documentElement.setAttribute('lang', lang);
    }
}
