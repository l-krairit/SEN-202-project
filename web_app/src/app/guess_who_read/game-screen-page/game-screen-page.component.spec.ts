import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GameScreenPageComponent } from './game-screen-page.component';

describe('GameScreenPageComponent', () => {
  let component: GameScreenPageComponent;
  let fixture: ComponentFixture<GameScreenPageComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GameScreenPageComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(GameScreenPageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
