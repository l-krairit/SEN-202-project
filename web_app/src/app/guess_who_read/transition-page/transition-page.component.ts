// transition-page.component.ts
import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-transition-page',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="transition-container">
      <video 
        #transitionVideo
        class="transition-video"
        [src]="'assets/video/transition1.mp4'"
        autoplay
        muted
        playsinline
        (ended)="onVideoEnd()">
      </video>
    </div>
  `,
  styles: [`
    .transition-container {
      width: 1920px;
      height: 1080px;
      position: fixed;
      top: 0;
      left: 0;
      overflow: hidden;
    }

    .transition-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `]
})
export class TransitionPageComponent implements OnInit {
  private router = inject(Router);
  private gameData: any;
  private sessionId: string = '';
  private playerName: string = '';
  videoLoaded = false;

  ngOnInit() {
    const video = document.createElement('video');
    video.src = '../src/assets/video/transition1.mp4';
    video.preload = 'auto';
    video.onloadeddata = () => {
      this.videoLoaded = true;
    };
    const navigation = this.router.getCurrentNavigation();
    const state = navigation?.extras.state || history.state;

    this.gameData = state?.gameData;
    this.sessionId = state?.sessionId;
    this.playerName = state?.playerName;
  }

  onVideoEnd() {
    // Navigate to game after video ends
    this.router.navigate(['/game'], {
      state: {
        gameData: this.gameData,
        sessionId: this.sessionId,
        playerName: this.playerName
      }
    });
  }
}