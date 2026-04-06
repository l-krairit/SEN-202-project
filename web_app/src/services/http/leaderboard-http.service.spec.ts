import { TestBed } from '@angular/core/testing';

import { LeaderboardHttpService } from './leaderboard-http.service';

describe('LeaderboardHttpService', () => {
  let service: LeaderboardHttpService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LeaderboardHttpService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
