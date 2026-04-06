import { Routes } from '@angular/router';
import { DirectoryPageComponent } from './text_to_track/directory-page/directory-page.component';
import { InfoPageComponent } from './text_to_track/info-page/info-page.component';
import { QrPageComponent } from './text_to_track/qr-page/qr-page.component';

import { CompletePageComponent } from './guess_who_read/complete-page/complete-page.component';
import { GameScreenPageComponent } from './guess_who_read/game-screen-page/game-screen-page.component';
import { EnterNamePageComponent } from './guess_who_read/enter-name-page/enter-name-page.component';
import { InstructionPageComponent } from './guess_who_read/instruction-page/instruction-page.component';
import { LandingPageComponent } from './guess_who_read/landing-page/landing-page.component';

import { AdminPageComponent } from './admin/admin-page/admin-page.component';
import { LeaderboardPageComponent } from './leaderboard/leaderboard-page/leaderboard-page.component';
import { TransitionPageComponent } from './guess_who_read/transition-page/transition-page.component';
import { CountdownPageComponent } from './leaderboard/countdown-page/countdown-page.component';

export const routes: Routes = [
    { path: 'directory', component: DirectoryPageComponent },
    { path: 'info/:id', component: InfoPageComponent },
    { path: 'qr', component: QrPageComponent },
    { path: 'landing', component: LandingPageComponent },
    { path: 'name', component: EnterNamePageComponent },
    { path: 'instructions', component: InstructionPageComponent },
    { path: 'transition', component: TransitionPageComponent },
    { path: 'game', component: GameScreenPageComponent },
    { path: 'complete', component: CompletePageComponent },
    { path: 'admin', component: AdminPageComponent },
    { path: 'leaderboard', component: LeaderboardPageComponent },
    { path: 'countdown', component: CountdownPageComponent },
    { path: '', redirectTo: '/directory', pathMatch: 'full' },
];
