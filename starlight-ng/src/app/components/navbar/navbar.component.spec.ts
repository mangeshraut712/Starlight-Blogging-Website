import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';

import { AuthService } from 'src/app/services/auth.service';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent', () => {
  let component: NavbarComponent;
  let fixture: ComponentFixture<NavbarComponent>;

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
    const auth = spyOn(TestBed.inject(AuthService), 'isLoggedIn').and.returnValue(false);
    fixture.detectChanges();
    const findSavedLink = () => Array.from(fixture.nativeElement.querySelectorAll(
      '.mobile-nav a',
    ) as NodeListOf<HTMLAnchorElement>).find((link) => link.textContent?.trim() === 'Saved');

    expect(findSavedLink()).toBeUndefined();

    auth.and.returnValue(true);
    fixture.destroy();
    fixture = TestBed.createComponent(NavbarComponent);
    fixture.detectChanges();
    const saved = findSavedLink();
    expect(saved?.getAttribute('href')).toBe('/bookmarks');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
