import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { UserService } from './user.service';

describe('UserService', () => {
  let service: UserService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(UserService);
  });

  it('requests the signed-in reader’s follow state on author profiles', () => {
    const http = TestBed.inject(HttpTestingController);
    service.getAuthor('ada').subscribe();
    const profile = http.expectOne(req => req.url.endsWith('/api/authors/ada'));
    expect(profile.request.withCredentials).toBe(true);
    profile.flush({ id: 1, is_following: true });
    http.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
