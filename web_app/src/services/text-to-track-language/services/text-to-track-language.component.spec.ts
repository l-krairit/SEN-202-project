import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TextToTrackLanguageComponent } from './text-to-track-language.component';

describe('TextToTrackLanguageComponent', () => {
  let component: TextToTrackLanguageComponent;
  let fixture: ComponentFixture<TextToTrackLanguageComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TextToTrackLanguageComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(TextToTrackLanguageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
