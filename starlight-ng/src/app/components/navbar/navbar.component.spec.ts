import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';

import { AuthService } from 'src/app/services/auth.service';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent', () => {
  let component: NavbarComponent;
  let fixture: ComponentFixture<NavbarComponent>;

  afterEach(() => vi.restoreAllMocks());

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule, FormsModule],
      declarations: [ NavbarComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(NavbarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('exposes the reading list in signed-in mobile navigation only', () => {
    const auth = vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(false);
    fixture.detectChanges();
    const findSavedLink = () => (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLAnchorElement>('.mobile-nav a[href="/bookmarks"]');

    expect(findSavedLink()).toBeNull();

    auth.mockReturnValue(true);
    fixture.destroy();
    fixture = TestBed.createComponent(NavbarComponent);
    fixture.detectChanges();
    const saved = findSavedLink();
    expect(saved?.getAttribute('href')).toBe('/bookmarks');
  });

  it('keeps the active desktop link white on its purple background', () => {
    const link = fixture.nativeElement.querySelector('.desktop-nav .nav-link');
    link.classList.add('active');
    expect(getComputedStyle(link).color).toBe('rgb(255, 255, 255)');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('dismisses the open mobile navigation with Escape and focuses the toggle', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = navbar.querySelector<HTMLButtonElement>('.mobile-toggle');
    if (!toggle) throw new Error('Expected mobile menu toggle');
    const focus = vi.spyOn(toggle, 'focus');
    toggle.click();
    fixture.detectChanges();
    const menu = navbar.querySelector('#mobile-navigation');
    const link = menu?.querySelector('a');
    if (!menu || !link) throw new Error('Expected mobile menu and its first link');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe(menu.id);

    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(focus).toHaveBeenCalledTimes(1);

    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(focus).toHaveBeenCalledTimes(1);

    toggle.click();
    fixture.detectChanges();
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it('leaves Escape on unrelated header controls alone', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = navbar.querySelector<HTMLButtonElement>('.mobile-toggle');
    const theme = navbar.querySelector<HTMLButtonElement>('.theme-toggle');
    if (!toggle || !theme) throw new Error('Expected mobile and theme buttons');
    const focus = vi.spyOn(toggle, 'focus');
    toggle.click();
    fixture.detectChanges();

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    theme.dispatchEvent(escape);
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(escape.defaultPrevented).toBe(false);
    expect(focus).not.toHaveBeenCalled();
  });
});
