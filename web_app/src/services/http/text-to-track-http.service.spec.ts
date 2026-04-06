import { TestBed } from '@angular/core/testing';

import { TextToTrackHttpService } from './text-to-track-http.service';

describe('TextToTrackHttpService', () => {
  let service: TextToTrackHttpService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TextToTrackHttpService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
