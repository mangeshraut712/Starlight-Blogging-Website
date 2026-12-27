import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { EMPTY, of, Subject } from 'rxjs';
import { Post } from 'src/app/models/post';
import { AuthService } from 'src/app/services/auth.service';
import { PostService } from 'src/app/services/post.service';
import { BookmarksComponent } from './bookmarks.component';

describe('BookmarksComponent', () => {
  it('shows a loading error and an empty state only after a successful retry', async () => {
    const first = new Subject<Post[]>();
    const getBookmarks = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(of([]));
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule],
      declarations: [BookmarksComponent],
      providers: [
        { provide: AuthService, useValue: { isLoggedIn: () => true } },
        { provide: PostService, useValue: { deletedPost$: EMPTY, getBookmarks } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    const fixture = TestBed.createComponent(BookmarksComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('.loading')).not.toBeNull();

    fixture.componentInstance.loadBookmarks();
    expect(getBookmarks).toHaveBeenCalledTimes(1);

    first.error(new Error('Synthetic load problem'));
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    expect(page.textContent).not.toContain('No saved stories yet');

    page.querySelector('button')?.click();
    fixture.detectChanges();
    expect(getBookmarks).toHaveBeenCalledTimes(2);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.textContent).toContain('No saved stories yet');
  });
});
