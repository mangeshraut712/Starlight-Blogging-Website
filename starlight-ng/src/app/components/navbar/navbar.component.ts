import { Component, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from 'src/app/services/auth.service';
import { ThemeService } from 'src/app/services/theme.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css']
})
export class NavbarComponent implements OnDestroy {
  private releaseWidthListener?: () => void;
  mobileMenuOpen = false;
  searchQuery = '';

  constructor(
    private router: Router,
    private authService: AuthService,
    public themeService: ThemeService
  ) { }

  isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  toggleMobileMenu(event: MouseEvent, toggle: HTMLButtonElement, panel: HTMLElement, brand: HTMLAnchorElement): void {
    // WebKit can leave focus on the page after a pointer click, losing Escape.
    if (event.detail > 0) toggle.focus({ preventScroll: true });
    if (this.mobileMenuOpen) {
      this.closeMobileMenu();
      return;
    }
    this.mobileMenuOpen = true;
    const mobile = window.matchMedia('(max-width: 991px)');
    const onChange = (change: MediaQueryListEvent) => {
      if (change.matches) return;
      // Layout may blur the hidden toggle before the change event reaches us.
      const active = document.activeElement;
      if (active === toggle || active === document.body) brand.focus({ preventScroll: true });
      this.leaveMobileMenu(panel, brand);
    };
    mobile.addEventListener('change', onChange);
    this.releaseWidthListener = () => { mobile.removeEventListener('change', onChange); };
  }

  ngOnDestroy(): void {
    this.releaseWidthListener?.();
  }

  leaveMobileMenu(panel: HTMLElement, target: HTMLElement): void {
    if (!this.mobileMenuOpen) return;
    if (panel.contains(document.activeElement)) target.focus({ preventScroll: true });
    this.closeMobileMenu();
  }

  closeMobileMenu(headerClick?: MouseEvent): void {
    if (this.mobileMenuOpen && headerClick?.currentTarget instanceof HTMLElement) {
      headerClick.currentTarget.focus({ preventScroll: true });
    }
    this.releaseWidthListener?.();
    this.releaseWidthListener = undefined;
    this.mobileMenuOpen = false;
  }

  finishAccountAction(target: HTMLElement): void {
    // Bootstrap hides the selected item, and signing out removes the account toggle.
    this.closeMobileMenu();
    target.focus({ preventScroll: true });
  }

  dismissMobileMenu(event: Event, toggle: HTMLButtonElement): void {
    if (!this.mobileMenuOpen) return;
    event.preventDefault();
    this.closeMobileMenu();
    toggle.focus();
  }

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  submitSearch(): void {
    if (this.searchQuery.trim()) {
      this.router.navigate(['/search'], { queryParams: { q: this.searchQuery.trim() } });
      this.searchQuery = '';
      this.closeMobileMenu();
    }
  }

  logout(): void {
    this.authService.logout().subscribe({
      next: () => {
        this.router.navigate(['/']);
      },
      error: (error) => {
        console.error('Logout error:', error);
        // Even if logout fails on server, clear local data and redirect
        this.authService.clearAuthData();
        this.router.navigate(['/']);
      }
    });
  }
}
