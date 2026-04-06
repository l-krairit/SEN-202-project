import { Injectable, signal } from '@angular/core';

export type Language = 'en' | 'th';

export interface GuessWhoTranslations {
    [key: string]: {
        en: string;
        th: string;
    };
}

@Injectable({
    providedIn: 'root' // Still global, but only used by guess_who_read components
})

export class GuessWhoLanguageService {
    private currentLanguage = signal<Language>('th');

    public language = this.currentLanguage.asReadonly();

    private translations: GuessWhoTranslations = {
        // Landing page
        'landing.title': {
            en: 'GUESS WHO\nREAD IT?',
            th: 'GUESS WHO\nREAD IT?'
        },
        'landing.subtitle': {
            en: 'Touch to Start Game',
            th: 'สัมผัสเพื่อเริ่มเกมส์'
        },

        // Instructions
        'instruction.title': {
            en: 'How to Play',
            th: 'วิธีเล่นเกม'
        },

        'instruction.content': {
            en: `• 5 Rounds of Mystery Voices
                • Listen close: a secret celeb is reading!
                • You’ve got 10 seconds to lock your guess.
                • The faster you answer, the higher your score. 
                • Max Score: 1000 points - can you beat it?`,
            th: `• ทายเสียงปริศนา 5 รอบชี้ชะตา 
            • เสียงลือ เสียงเล่า...อ่าน…เสียงนี้คือใคร!?
            • เวลาจำกัด 10 วินาที ต่อข้อ
            • ยิ่งตอบเร็ว แต้มยิ่งสูง
            • สะสมได้สูงสุด 1000 คะแนน
            • ใครเร็วกว่า ใครแม่นกว่า คือแชมป์!`
        },

        'instruction.start': {
            en: 'Begin',
            th: 'เริ่ม'
        },

        // Game screen
        'game.round': {
            en: 'ROUND',
            th: 'รอบที่'
        },
        'game.correct': {
            en: 'CORRECT:',
            th: 'คำตอบที่ถูก:'
        },
        'game.time': {
            en: 'TIME:',
            th: 'เวลา:'
        },
        'game.score': {
            en: 'SCORE:',
            th: 'คะแนน:'
        },
        'game.next': {
            en: 'Next',
            th: 'ถัดไป'
        },

        // Enter name
        'enterName.title': {
            en: 'Enter Your Name',
            th: 'ใส่ชื่อของคุณ'
        },
        'enterName.lowercase': {
            en: 'Lowercase',
            th: 'ตัวพิมพ์เล็ก'
        },
        'enterName.uppercase': {
            en: 'Uppercase',
            th: 'ตัวพิมพ์ใหญ่'
        },
        'enterName.delete': {
            en: 'Delete',
            th: 'ลบอักษร'
        },
        'enterName.space': {
            en: 'Space',
            th: 'วรรค'
        },
        'enterName.confirm': {
            en: 'Confirm →',
            th: 'ยืนยัน →'
        },

        // Complete
        'complete.title': {
            en: 'MISSION COMPLETE!',
            th: 'ภารกิจสำเร็จ!'
        },

        'complete.correct_answer': {
            en: 'Corrent:',
            th: 'คำตอบที่ถูก:'
        },

        'complete.timer': {
            en: 'Time:',
            th: 'เวลา:'
        },

        'complete.final_score': {
            en: 'Final Score:',
            th: 'คะแนนสุดท้าย:'
        },

        // Common language selector
        'menu.changeLanguage': {
            en: 'Language:',
            th: 'เปลี่ยนภาษา:'
        },
        'menu.english': {
            en: 'English',
            th: 'อังกฤษ'
        },
        'menu.thai': {
            en: 'Thai',
            th: 'ไทย'
        }
    };

    setLanguage(language: Language) {
        this.currentLanguage.set(language);
        console.log('GuessWhoGame Language changed to:', language);
    }

    translate(key: string): string {
        const translation = this.translations[key];
        if (!translation) {
            console.warn(`[GuessWhoGame] Translation missing for key: ${key}`);
            return key;
        }
        return translation[this.currentLanguage()];
    }

    getCurrentLanguage(): Language {
        return this.currentLanguage();
    }
}