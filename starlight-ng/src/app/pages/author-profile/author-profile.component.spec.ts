import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PostService } from 'src/app/services/post.service';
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
  let users: { getAuthor: (u: string) => Subject<User>; getAuthorPosts: (u: string, page?: number) => unknown; followUser: () => unknown };
  let fixture: ComponentFixture<AuthorProfileComponent>;
  let component: AuthorProfileComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;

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
        provideHttpClient(), provideHttpClientTesting(),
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

  describe('following authors', () => {
    function followButton() {
      const element = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.btn-follow');
      if (!element) throw new Error('Expected a follow button on the author profile');
      return element;
    }
    let request: Subject<{ following: boolean }>;

    beforeEach(() => {
      const auth = TestBed.inject(AuthService);
      auth.isLoggedIn = () => true;
      auth.getUid = () => '99';
      request = new Subject();
      users.followUser = () => request;
      authors['ada'].next(author(1, 'ada', 'Ada'));
      fixture.detectChanges();
    });

    it('keeps a late follow response off the next profile', () => {
      followButton().click();
      params.next({ username: 'bob' });
      authors['bob'].next(author(2, 'bob', 'Bob'));
      fixture.detectChanges();
      expect(followButton().disabled).toBe(false);
      request.next({ following: true });
      fixture.detectChanges();
      expect(followButton().getAttribute('aria-pressed')).toBe('false');
      expect(text()).toContain('Bob Writer');
    });

    it('submits one change while pending and updates the follower count', () => {
      let calls = 0;
      users.followUser = () => { calls++; return request; };
      followButton().click();
      component.toggleFollow();
      fixture.detectChanges();
      expect(calls).toBe(1);
      expect(followButton().disabled).toBe(true);
      request.next({ following: true });
      request.complete();
      fixture.detectChanges();
      expect(followButton().disabled).toBe(false);
      expect(followButton().getAttribute('aria-pressed')).toBe('true');
      expect(text()).toContain('1 follower');
    });

    it('uses the actual count when the server already follows the author', () => {
      authors['ada'].next({ ...author(1, 'ada', 'Ada'), follower_count: 8 });
      users.followUser = () => of({ following: true, follower_count: 8 });
      component.toggleFollow();
      fixture.detectChanges();
      expect(component.author?.follower_count).toBe(8);
      expect(followButton().getAttribute('aria-pressed')).toBe('true');
    });

    it('lets the reader retry after a failure without changing the pressed state', () => {
      followButton().click();
      request.error(new Error('offline'));
      fixture.detectChanges();
      expect(text()).toContain('Could not update your follow status');
      expect(followButton().disabled).toBe(false);
      expect(followButton().getAttribute('aria-pressed')).toBe('false');
      users.followUser = () => of({ following: true });
      followButton().click();
      fixture.detectChanges();
      expect(text()).not.toContain('Could not update your follow status');
      expect(followButton().getAttribute('aria-pressed')).toBe('true');
    });

    for (const initial of [false, true]) {
      for (const fresh of [false, true]) {
        it(`handles a ${fresh ? 'fresh' : 'stale'} profile arriving after ${initial ? 'unfollow' : 'follow'}`, () => {
          const snapshot = (following: boolean) => ({
            ...author(1, 'ada', 'Ada'), is_following: following, follower_count: following ? 6 : 5
          });
          authors['ada'].next(snapshot(initial));
          component.toggleFollow();
          params.next({ username: 'bob' });
          params.next({ username: 'ada' });
          request.next({ following: !initial });
          request.complete();
          authors['ada'].next(snapshot(fresh ? !initial : initial));
          fixture.detectChanges();
          expect(followButton().getAttribute('aria-pressed')).toBe(String(!initial));
          expect(component.author?.follower_count).toBe(initial ? 5 : 6);

          // A later profile request may reflect a new change from another device.
          params.next({ username: 'bob' });
          params.next({ username: 'ada' });
          authors['ada'].next(snapshot(initial));
          expect(component.isFollowing).toBe(initial);
        });
      }
    }

    it('keeps a pending change on a return visit without counting it twice', () => {
      followButton().click();
      params.next({ username: 'bob' });
      params.next({ username: 'ada' });
      authors['ada'].next({ ...author(1, 'ada', 'Ada'), is_following: true, follower_count: 6 });
      fixture.detectChanges();
      expect(followButton().disabled).toBe(true);
      request.next({ following: true });
      request.complete();
      fixture.detectChanges();
      expect(followButton().disabled).toBe(false);
      expect(component.author?.follower_count).toBe(6);
      users.followUser = () => of({ following: false });
      followButton().click();
      fixture.detectChanges();
      expect(component.author?.follower_count).toBe(5);
      expect(followButton().getAttribute('aria-pressed')).toBe('false');
    });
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

  it('distinguishes a temporary author lookup failure from a missing author', () => {
    authors['ada'].error({ status: 500 });
    fixture.detectChanges();
    expect(text()).toContain('Could not load this author');
    expect(text()).not.toContain('Author not found');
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
    expect(text()).not.toContain('No published stories yet.');
    expect(text()).toContain("Couldn't load stories.");
    const requested: number[] = [];
    const retry = new Subject<PostsPage>();
    users.getAuthorPosts = (_name, n = 1) => {
      requested.push(n);
      return n === 1 ? retry : of({ ...page('Recovered', 'Another story'), page: 2 });
    };
    const retryButton = fixture.debugElement.query(By.css('.btn-load-more'));
    if (!retryButton) throw new Error('Expected the first-page retry button');
    retryButton.nativeElement.click();
    fixture.detectChanges();
    expect(retryButton.nativeElement.disabled).toBe(true);
    expect(text()).not.toContain('No published stories yet.');
    retry.next({ ...page('Recovered'), has_more: true });
    fixture.detectChanges();
    expect(text()).toContain('Recovered');
    const more = fixture.debugElement.query(By.css('.btn-load-more'));
    if (!more) throw new Error('Expected the next page to be available');
    more.nativeElement.click();
    fixture.detectChanges();
    expect(requested).toEqual([1, 2]);
    expect(text()).toContain('Another story');
  });

  it('drops an outstanding first-page retry when visiting an author with no stories', () => {
    const retry = new Subject<PostsPage>();
    users.getAuthorPosts = () => throwError(() => new Error('down'));
    authors['ada'].next(author(1, 'ada', 'Ada'));
    fixture.detectChanges();
    users.getAuthorPosts = () => retry;
    fixture.nativeElement.querySelector('.btn-load-more').click();
    params.next({ username: 'bob' });
    users.getAuthorPosts = () => of(page());
    authors['bob'].next(author(2, 'bob', 'Bob'));
    retry.next(page('Old story'));
    fixture.detectChanges();
    expect(text()).toContain('Bob Writer');
    expect(text()).not.toContain('Old story');
    expect(fixture.nativeElement.querySelector('.btn-load-more')).toBeNull();
    expect(text()).toContain('No published stories yet.');
  });

  describe('more than one page of stories', () => {
    function pageOf(n: number, ids: number[], hasMore: boolean): PostsPage {
      const posts = ids.map(id => ({ id, title: 'Story ' + id, slug: 's' + id, excerpt: '', likes: 0 }) as unknown as Post);
      return { posts, page: n, per_page: 2, total: 5, has_more: hasMore };
    }
    const button = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(b =>
        /Load more|Try again/.test(b.textContent)
      );

    it('loads the next page on request and hides the button on the last page', () => {
      const requested: number[] = [];
      users.getAuthorPosts = (_u: string, n = 1) => {
        requested.push(n);
        return of(n === 1 ? pageOf(1, [1, 2], true) : n === 2 ? pageOf(2, [2, 3, 4], true) : pageOf(3, [5], false));
      };
      authors['ada'].next(author(1, 'ada', 'Ada'));
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([1, 2]);
      expect(button()?.textContent).toContain('Load more stories');

      button()?.click();
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([1, 2, 3, 4]);

      button()?.click();
      fixture.detectChanges();
      expect(requested).toEqual([1, 2, 3]);
      expect(component.posts.map(p => p.id)).toEqual([1, 2, 3, 4, 5]);
      expect(component.hasMore).toBe(false);
      expect(button()).toBeUndefined();
    });

    it('keeps the loaded stories and offers a retry when the next page fails', () => {
      let fail = true;
      users.getAuthorPosts = (_u: string, n = 1) =>
        n === 1 ? of(pageOf(1, [1, 2], true)) : fail ? throwError(() => new Error('down')) : of(pageOf(2, [3], false));
      authors['ada'].next(author(1, 'ada', 'Ada'));
      fixture.detectChanges();

      button()?.click();
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([1, 2]);
      expect(text()).toContain("Couldn't load more stories.");
      expect(button()?.textContent).toContain('Try again');

      fail = false;
      button()?.click();
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([1, 2, 3]);
      expect(text()).not.toContain("Couldn't load more stories.");
    });

    it('drops a next-page reply that arrives after the reader moved to another author', () => {
      const late = new Subject<PostsPage>();
      users.getAuthorPosts = (u: string, n = 1) => (n === 1 ? of(pageOf(1, u === 'ada' ? [1] : [9], true)) : late);
      authors['ada'].next(author(1, 'ada', 'Ada'));
      fixture.detectChanges();
      button()?.click();

      params.next({ username: 'bob' });
      authors['bob'].next(author(2, 'bob', 'Bob'));
      late.next(pageOf(2, [2], false));
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([9]);
      expect(component.page).toBe(1);
    });

    it('drops a pending next page when the reader leaves and comes back to the same author', () => {
      const late = new Subject<PostsPage>();
      users.getAuthorPosts = (_u: string, n = 1) => (n === 1 ? of(pageOf(1, [1, 2], true)) : late);
      authors['ada'].next(author(1, 'ada', 'Ada'));
      fixture.detectChanges();
      button()?.click();
      expect(late.observed).toBe(true);

      params.next({ username: 'bob' });
      params.next({ username: 'ada' });
      expect(late.observed).toBe(false);
      authors['ada'].next(author(1, 'ada', 'Ada'));
      late.next(pageOf(3, [5], false));
      late.error(new Error('late failure'));
      fixture.detectChanges();
      expect(component.posts.map(p => p.id)).toEqual([1, 2]);
      expect(component.page).toBe(1);
      expect(component.hasMore).toBe(true);
      expect(component.loadMoreFailed).toBe(false);
    });
  });

  function pendingLike(id: number) {
    TestBed.inject(PostService).likePost(id).subscribe({ error: () => {} });
    return TestBed.inject(HttpTestingController).expectOne(req =>
      req.method === 'POST' && req.url.endsWith('/posts/' + id + '/like'));
  }

  it('updates only the matching visible count on confirmation, including zero', () => {
    const like = pendingLike(1);
    users.getAuthorPosts = () => of(page('first', 'other'));
    authors['ada'].next(author(1, 'ada', 'Ada'));
    like.flush({ success: 'liked', likes: 3 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.preview-stats span').textContent.trim()).toBe('3');
    pendingLike(1).flush({}, { status: 503, statusText: 'Unavailable' });
    pendingLike(1).flush({ success: 'unliked' });
    expect(component.posts.map(post => post.likes)).toEqual([3, 0]);
    pendingLike(1).flush({ success: 'unliked', likes: 0 });
    expect(component.posts[0].likes).toBe(0);
  });

  it('discards likes from a cancelled page before a fresh author read', () => {
    const more = new Subject<PostsPage>();
    users.getAuthorPosts = (_, n) => n === 2 ? more : of({ ...page('first'), has_more: true });
    authors['ada'].next(author(1, 'ada', 'Ada'));
    component.loadMore();
    pendingLike(2).flush({ success: 'liked', likes: 9 });

    // Leave before page two emits, so its success handler never clears the update.
    params.next({ username: 'bob' });
    expect(more.observed).toBe(false);
    params.next({ username: 'ada' });
    const fresh = page('first', 'second');
    fresh.posts[1].likes = 12;
    users.getAuthorPosts = () => of(fresh);
    authors['ada'].next(author(1, 'ada', 'Ada'));
    expect(component.posts[1].likes).toBe(12);
  });

  it('protects only overlapping reads across pages and accepts fresh totals on return', () => {
    const first = new Subject<PostsPage>();
    const more = new Subject<PostsPage>();
    users.getAuthorPosts = (_, n) => n === 2 ? more : first;
    authors['ada'].next(author(1, 'ada', 'Ada'));
    pendingLike(1).flush({ success: 'liked', likes: 4 });
    first.next({ ...page('first'), has_more: true });
    component.loadMore();
    pendingLike(2).flush({ success: 'liked', likes: 9 });
    more.next({ ...page('first', 'second'), page: 2 });
    expect(component.posts.map(post => post.likes)).toEqual([4, 9]);
    params.next({ username: 'bob' });
    expect(component.posts).toEqual([]);
    params.next({ username: 'ada' });
    const fresh = page('first', 'second');
    fresh.posts[0].likes = 10;
    users.getAuthorPosts = () => of(fresh);
    authors['ada'].next(author(1, 'ada', 'Ada'));
    expect(component.posts.map(post => post.likes)).toEqual([10, 0]);
  });
});
