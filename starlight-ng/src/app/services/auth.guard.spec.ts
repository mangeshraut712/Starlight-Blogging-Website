import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { firstValueFrom, of } from 'rxjs';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let authService: { isLoggedIn: ReturnType<typeof vi.fn<AuthService['isLoggedIn']>>; validateSession: ReturnType<typeof vi.fn<AuthService['validateSession']>> };

  beforeEach(() => {
    authService = { isLoggedIn: vi.fn<AuthService['isLoggedIn']>(), validateSession: vi.fn<AuthService['validateSession']>() };
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      providers: [
        AuthGuard,
        { provide: AuthService, useValue: authService }
      ]
    });
    guard = TestBed.inject(AuthGuard);
  });

  it('redirects guests to login with returnUrl', () => {
    authService.isLoggedIn.mockReturnValue(false);
    const router = TestBed.inject(Router);
    const result = guard.canActivate({} as any, { url: '/new-post' } as any);
    expect(result).toEqual(router.createUrlTree(['/login'], { queryParams: { returnUrl: '/new-post' } }));
  });

  it('allows authenticated users with valid session', async () => {
    authService.isLoggedIn.mockReturnValue(true);
    authService.validateSession.mockReturnValue(of(true));
    const result = guard.canActivate({} as any, { url: '/new-post' } as any);
    if (typeof result !== 'object' || !('subscribe' in result)) {
      throw new Error('expected observable');
    }
    expect(await firstValueFrom(result)).toBe(true);
  });
});
