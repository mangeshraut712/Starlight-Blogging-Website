import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';

import { AuthService } from 'src/app/services/auth.service';
import { NavbarComponent } from './navbar.component';

function requiredControl(navbar: HTMLElement, selector: string): HTMLElement {
  const control = navbar.querySelector<HTMLElement>(selector);
  if (!control) throw new Error(`Missing navbar control: ${selector}`);
  return control;
}

describe('NavbarComponent', () => {
  let component: NavbarComponent;
  let fixture: ComponentFixture<NavbarComponent>;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    vi.stubGlobal('matchMedia', () => new EventTarget());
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

  it('focuses a pointer-opened toggle and makes the closing panel immediately inert', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    const panel = requiredControl(navbar, '#mobile-navigation');
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(toggle);
    expect(panel.hasAttribute('inert')).toBe(false);
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(panel.hasAttribute('inert')).toBe(true);
  });

  it('keeps focus on the clicked header control when it closes the panel', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    const link = requiredControl(navbar, '.mobile-nav a');
    for (const selector of ['.mobile-toggle', '.auth-link', '.brand-link']) {
      const target = requiredControl(navbar, selector);
      toggle.click();
      fixture.detectChanges();
      link.focus();
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(target);
    }
  });

  it('clears the panel before account actions and focuses controls that stay visible', () => {
    vi.spyOn(TestBed.inject(AuthService), 'isLoggedIn').mockReturnValue(true);
    fixture.destroy();
    fixture = TestBed.createComponent(NavbarComponent);
    fixture.detectChanges();
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    const account = requiredControl(navbar, '#userMenu');
    const logout = vi.spyOn(fixture.componentInstance, 'logout').mockImplementation(() => undefined);
    toggle.click();
    fixture.detectChanges();
    account.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(account);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const profile = requiredControl(navbar, 'a.dropdown-item');
    profile.focus();
    profile.click();
    expect(document.activeElement).toBe(account);
    requiredControl(navbar, '.logout-item').click();
    expect(logout).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(requiredControl(navbar, '.brand-link'));
  });

  it('releases the mobile panel on browser Back', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    toggle.click();
    fixture.detectChanges();
    requiredControl(navbar, '.mobile-nav a').focus();
    window.dispatchEvent(new PopStateEvent('popstate'));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('keeps the mobile panel on small resizes and releases it at desktop width', () => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    const layout = Object.assign(new EventTarget(), { matches: true });
    const listen = vi.spyOn(layout, 'addEventListener');
    const remove = vi.spyOn(layout, 'removeEventListener');
    const matchMedia = vi.fn(() => layout);
    vi.stubGlobal('matchMedia', matchMedia);
    try {
      toggle.click();
      fixture.detectChanges();
      requiredControl(navbar, '.mobile-nav a').focus();
      window.dispatchEvent(new Event('resize'));
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(matchMedia).toHaveBeenCalledTimes(1);
      expect(matchMedia).toHaveBeenCalledWith('(max-width: 991px)');
      layout.matches = false;
      layout.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(navbar.querySelector('.brand-link'));
      expect(remove).toHaveBeenCalledWith('change', listen.mock.calls[0][1]);

      layout.matches = true;
      toggle.click();
      toggle.click();
      expect(remove).toHaveBeenCalledTimes(2);
      toggle.click();
      fixture.destroy();
      expect(remove).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(['blurred toggle', 'visible theme'])('keeps focus visible on desktop after a %s', mode => {
    const navbar: HTMLElement = fixture.nativeElement;
    const toggle = requiredControl(navbar, '.mobile-toggle');
    const theme = requiredControl(navbar, '.theme-toggle');
    const layout = new EventTarget();
    vi.stubGlobal('matchMedia', () => layout);
    try {
      toggle.click();
      fixture.detectChanges();
      toggle.focus();
      if (mode === 'visible theme') theme.focus();
      else toggle.blur();
      layout.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
      fixture.detectChanges();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(mode === 'visible theme' ? theme : navbar.querySelector('.brand-link'));
    } finally {
      vi.unstubAllGlobals();
    }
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
