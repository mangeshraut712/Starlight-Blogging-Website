import { Component, ChangeDetectionStrategy } from '@angular/core';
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
export class NavbarComponent {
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

  toggleMobileMenu(event: MouseEvent, toggle: HTMLButtonElement): void {
    this.mobileMenuOpen = !this.mobileMenuOpen;
    // WebKit can leave focus on the page after a pointer click, losing Escape.
    if (event.detail > 0) toggle.focus({ preventScroll: true });
  }

  leaveMobileMenu(panel: HTMLElement, target: HTMLElement): void {
    if (!this.mobileMenuOpen) return;
    if (panel.contains(document.activeElement)) target.focus({ preventScroll: true });
    this.closeMobileMenu();
  }

  checkMenuWidth(panel: HTMLElement, toggle: HTMLButtonElement, brand: HTMLAnchorElement): void {
    if (!this.mobileMenuOpen || window.matchMedia('(max-width: 991px)').matches) return;
    // The mobile toggle is no longer available on desktop.
    if (document.activeElement === toggle) brand.focus({ preventScroll: true });
    this.leaveMobileMenu(panel, brand);
  }

  closeMobileMenu(headerClick?: MouseEvent): void {
    if (this.mobileMenuOpen && headerClick?.currentTarget instanceof HTMLElement) {
      headerClick.currentTarget.focus({ preventScroll: true });
    }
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
