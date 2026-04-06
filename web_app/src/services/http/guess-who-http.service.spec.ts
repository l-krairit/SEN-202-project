import { TestBed } from '@angular/core/testing';

import { GuessWhoHttpService } from './guess-who-http.service';

describe('GuessWhoHttpService', () => {
  let service: GuessWhoHttpService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GuessWhoHttpService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
