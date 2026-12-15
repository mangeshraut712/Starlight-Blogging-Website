import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  const STORAGE_KEY = 'starlight_theme';

  function stubSystemPreference(prefersDark: boolean): void {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: prefersDark })));
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
  });

  it('uses the system preference when no theme is stored', () => {
    stubSystemPreference(true);
    const service = TestBed.inject(ThemeService);
    expect(service.currentTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('falls back to the system preference when the stored value is invalid', () => {
    localStorage.setItem(STORAGE_KEY, 'blue');
    stubSystemPreference(false);
    const service = TestBed.inject(ThemeService);
    expect(service.currentTheme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('prefers a valid stored theme over the system preference', () => {
    localStorage.setItem(STORAGE_KEY, 'dark');
    stubSystemPreference(false);
    const service = TestBed.inject(ThemeService);
    expect(service.currentTheme).toBe('dark');
  });

  it('toggleTheme flips the theme, persists it and applies it to the document', () => {
    stubSystemPreference(false);
    const service = TestBed.inject(ThemeService);
    service.toggleTheme();
    expect(service.currentTheme).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('initializes and applies the system theme when reading storage is denied', () => {
    stubSystemPreference(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage access denied'); });
    const service = TestBed.inject(ThemeService);
    expect(service.currentTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('initializes when accessing the localStorage property itself is denied', () => {
    stubSystemPreference(false);
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('Storage access denied'); });
    const service = TestBed.inject(ThemeService);
    expect(service.currentTheme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('continues applying and publishing theme changes when persisting fails', () => {
    stubSystemPreference(false);
    const service = TestBed.inject(ThemeService);
    const themes: string[] = [];
    const subscription = service.theme$.subscribe(theme => themes.push(theme));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage quota exceeded'); });
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.currentTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(() => service.toggleTheme()).not.toThrow();
    expect(service.currentTheme).toBe('light');
    expect(themes).toEqual(['light', 'dark', 'light']);
    subscription.unsubscribe();
  });

});
