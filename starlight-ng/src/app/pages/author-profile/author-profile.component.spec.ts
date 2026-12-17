import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { AuthorProfileComponent } from './author-profile.component';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';
import { User } from 'src/app/models/user';
import { Post } from 'src/app/models/post';

type PostsPage = { posts: Post[]; page: number; per_page: number; total: number; has_more: boolean };

function author(id: number, username: string, first: string): User {
  return { id, username, first, last: 'Writer', is_following: false } as unknown as User;
}

function page(...titles: string[]): PostsPage {
  const posts = titles.map((title, i) => ({ id: i + 1, title, slug: 's' + i, excerpt: '', likes: 0 }) as unknown as Post);
  return { posts, page: 1, per_page: 12, total: posts.length, has_more: false };
}

describe('AuthorProfileComponent', () => {
  let params: BehaviorSubject<{ username: string }>;
  let authors: Record<string, Subject<User>>;
  let users: { getAuthor: (u: string) => Subject<User>; getAuthorPosts: (u: string) => unknown; followUser: () => unknown };
  let fixture: ComponentFixture<AuthorProfileComponent>;
  let component: AuthorProfileComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  beforeEach(async () => {
    params = new BehaviorSubject({ username: 'ada' });
    authors = { ada: new Subject<User>(), bob: new Subject<User>() };
    users = {
      getAuthor: (u: string) => authors[u] ?? (throwError(() => ({ status: 404 })) as unknown as Subject<User>),
      getAuthorPosts: (u: string) => of(page(u + ' story')),
      followUser: () => of({}),
    };

    await TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      declarations: [AuthorProfileComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { params } },
        { provide: UserService, useValue: users },
        { provide: AuthService, useValue: { isLoggedIn: () => false, getUid: (): string | null => null } },
        { provide: MetaService, useValue: { setPageMeta: () => {}, resetMeta: () => {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthorProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows the author and their posts once both load', () => {
    authors['ada'].next(author(1, 'ada', 'Ada'));
    fixture.detectChanges();
    expect(component.isLoading).toBe(false);
    expect(text()).toContain('Ada Writer');
    expect(text()).toContain('ada story');
  });

  it('shows a not-found message instead of an endless spinner for an unknown author', () => {
    params.next({ username: 'ghost' });
    fixture.detectChanges();
    expect(component.notFound).toBe(true);
    expect(component.isLoading).toBe(false);
    expect(text()).toContain('Author not found');
    expect(text()).toContain('@ghost');
    expect(text()).not.toContain('Loading author');
  });

  it('clears the previous author when the route moves to another one', () => {
    authors['ada'].next(author(1, 'ada', 'Ada'));
    fixture.detectChanges();
    expect(text()).toContain('Ada Writer');

    params.next({ username: 'bob' });
    fixture.detectChanges();
    expect(component.author).toBeUndefined();
    expect(component.posts).toEqual([]);
    expect(text()).not.toContain('Ada Writer');

    params.next({ username: 'ghost' });
    fixture.detectChanges();
    expect(text()).toContain('Author not found');
    expect(text()).not.toContain('Ada Writer');
  });

  it('ignores a late reply for an author the reader already left', () => {
    params.next({ username: 'bob' });
    authors['bob'].next(author(2, 'bob', 'Bob'));
    authors['ada'].next(author(1, 'ada', 'Ada'));
    fixture.detectChanges();
    expect(component.author?.username).toBe('bob');
    expect(text()).toContain('Bob Writer');
    expect(text()).not.toContain('Ada Writer');
  });

  it('still shows the author when their posts fail to load', () => {
    users.getAuthorPosts = () => throwError(() => new Error('down'));
    authors['ada'].next(author(1, 'ada', 'Ada'));
    fixture.detectChanges();
    expect(component.isLoading).toBe(false);
    expect(text()).toContain('Ada Writer');
    expect(text()).toContain('No published stories yet.');
  });
});
