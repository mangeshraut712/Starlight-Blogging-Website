import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject, map, Observable, Subject, of, throwError } from 'rxjs';

import { PostDetailComponent } from './post-detail.component';
import { PostService } from 'src/app/services/post.service';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';
import { Post } from 'src/app/models/post';
import { Comment } from 'src/app/models/comment';

function story(id: number, title: string, extra: Partial<Post> = {}): Post {
  return { id, slug: 's' + id, title, content: title + ' body', label: 'News', ...extra } as Post;
}

function comment(id: number, body: string): Comment {
  return { id, body } as unknown as Comment;
}

describe('PostDetailComponent navigation between stories', () => {
  let params: BehaviorSubject<{ slug?: string }>;
  let posts: Map<string, () => Observable<Post>>;
  let comments: Map<number, () => Observable<Comment[]>>;
  let fixture: ComponentFixture<PostDetailComponent>;
  let component: PostDetailComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;

  beforeEach(async () => {
    params = new BehaviorSubject<{ slug?: string }>({ slug: 'a' });
    posts = new Map<string, () => Observable<Post>>([['a', () => of(story(1, 'Alpha story', { is_liked: true, is_bookmarked: true }))], ['b', () => of(story(2, 'Beta story'))]]);
    comments = new Map<number, () => Observable<Comment[]>>([[1, () => of([comment(10, 'Alpha comment')])], [2, () => of([])]]);

    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, FormsModule],
      declarations: [PostDetailComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { params } },
        {
          provide: PostService,
          useValue: {
            getPostBySlug: (slug: string) => (posts.get(slug)?.() ?? throwError(() => ({ status: 404 }))),
            getPostComments: (id: number) => (comments.get(id)?.() ?? of([])),
          },
        },
        { provide: UserService, useValue: {} },
        { provide: AuthService, useValue: { isLoggedIn: () => false, getUid: (): string | null => null } },
        { provide: MetaService, useValue: { setPageMeta: () => {}, resetMeta: () => {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PostDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('recalculates reading progress after rendering a new story at a preserved offset', () => {
    const doc = document.documentElement;
    const layout = { scrollTop: 150, scrollHeight: 800, clientHeight: 200 };
    const previous = new Map(Object.keys(layout).map(key => [key, Object.getOwnPropertyDescriptor(doc, key)]));
    try {
      for (const [key, value] of Object.entries(layout)) {
        Object.defineProperty(doc, key, { configurable: true, value });
      }
      params.next({ slug: 'b' });
      fixture.detectChanges();
      expect(component.readingProgress).toBe(25);
    } finally {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(doc, key, descriptor);
        else Reflect.deleteProperty(doc, key);
      }
    }
  });

  describe('Reading List actions', () => {
    function readingListButton(): HTMLButtonElement {
      const control = fixture.debugElement.query(By.css('button:has(.bi-bookmark, .bi-bookmark-fill)'));
      if (!control) throw new Error('Reading List control is missing');
      return control.nativeElement;
    }

    beforeEach(() => {
      Object.assign(TestBed.inject(AuthService), { isLoggedIn: () => true });
      fixture.detectChanges();
    });

    it('keeps a save alive on teardown and shares its result on remount', () => {
      params.next({ slug: 'b' });
      const request = new Subject<{ bookmarked: boolean }>();
      const toggleBookmark = vi.fn().mockReturnValue(request);
      Object.assign(TestBed.inject(PostService), { toggleBookmark });
      component.toggleBookmark();
      fixture.destroy();
      expect(request.observed).toBe(true);
      fixture = TestBed.createComponent(PostDetailComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      component.toggleBookmark();
      expect(toggleBookmark).toHaveBeenCalledTimes(1);
      request.next({ bookmarked: true });
      expect(component.isBookmarked).toBe(true);
      expect(component.bookmarkPending).toBe(false);
    });

    it('does not share a pending removal with a different reader', () => {
      const auth = TestBed.inject(AuthService);
      Object.assign(auth, { getUid: () => 'first' });
      const request = new Subject<{ bookmarked: boolean }>();
      Object.assign(TestBed.inject(PostService), { toggleBookmark: () => request });
      component.toggleBookmark();
      params.next({ slug: 'b' });
      Object.assign(auth, { getUid: () => 'second' });
      params.next({ slug: 'a' });
      expect(component.bookmarkPending).toBe(false);
      request.next({ bookmarked: false });
      expect(component.isBookmarked).toBe(true);
    });

    for (const delayed of [true, false]) {
      it('honors a confirmed removal on return with delayed read ' + delayed, () => {
        const request = new Subject<{ bookmarked: boolean }>();
        Object.assign(TestBed.inject(PostService), { toggleBookmark: () => request });
        component.toggleBookmark();
        params.next({ slug: 'b' });
        const read = new Subject<Post>();
        if (delayed) posts.set('a', () => read);
        params.next({ slug: 'a' });
        request.next({ bookmarked: false });
        read.next(story(1, 'Alpha story', { is_bookmarked: true }));
        expect(component.isBookmarked).toBe(false);
        expect(component.bookmarkPending).toBe(false);
      });
    }

    it('keeps a single pending save and uses the confirmed state', () => {
      params.next({ slug: 'b' });
      fixture.detectChanges();
      const request = new Subject<{ bookmarked: boolean }>();
      const toggleBookmark = vi.fn().mockReturnValue(request);
      Object.assign(TestBed.inject(PostService), { toggleBookmark });
      readingListButton().focus();
      readingListButton().click();
      readingListButton().click();
      fixture.detectChanges();
      expect(toggleBookmark).toHaveBeenCalledTimes(1);
      expect(toggleBookmark).toHaveBeenCalledWith(2, true);
      expect(readingListButton().getAttribute('aria-disabled')).toBe('true');
      expect(readingListButton().getAttribute('aria-pressed')).toBe('false');
      request.next({ bookmarked: true });
      request.complete();
      fixture.detectChanges();
      expect(readingListButton().getAttribute('aria-pressed')).toBe('true');
      expect(readingListButton()).toBe(document.activeElement);
    });

    for (const saved of [false, true]) {
      it('keeps the previous state on failure and retries ' + (saved ? 'removal' : 'saving'), () => {
        if (!saved) params.next({ slug: 'b' });
        fixture.detectChanges();
        const toggleBookmark = vi.fn().mockReturnValueOnce(throwError(() => new Error('offline')))
          .mockReturnValue(of({ bookmarked: !saved }));
        Object.assign(TestBed.inject(PostService), { toggleBookmark });
        readingListButton().click();
        fixture.detectChanges();
        expect(readingListButton().getAttribute('aria-pressed')).toBe(String(saved));
        expect(text()).toContain('Could not update your Reading List');
        readingListButton().click();
        fixture.detectChanges();
        expect(readingListButton().getAttribute('aria-pressed')).toBe(String(!saved));
        expect(text()).not.toContain('Could not update your Reading List');
      });
    }

    it('rejects an unconfirmed response and allows a fresh attempt', () => {
      const toggleBookmark = vi.fn().mockReturnValueOnce(of({})).mockReturnValue(of({ bookmarked: false }));
      Object.assign(TestBed.inject(PostService), { toggleBookmark });
      readingListButton().click();
      fixture.detectChanges();
      expect(component.isBookmarked).toBe(true);
      expect(text()).toContain('Could not update your Reading List');
      readingListButton().click();
      expect(component.isBookmarked).toBe(false);
    });

    it('isolates pending writes and stale failures across story navigation', () => {
      const request = new Subject();
      const toggleBookmark = vi.fn().mockReturnValueOnce(request).mockReturnValue(of({ bookmarked: true }));
      Object.assign(TestBed.inject(PostService), { toggleBookmark });
      component.toggleBookmark();
      params.next({ slug: 'b' });
      component.toggleBookmark();
      expect(component.isBookmarked).toBe(true);
      params.next({ slug: 'a' });
      component.toggleBookmark();
      expect(toggleBookmark).toHaveBeenCalledTimes(2);
      request.error(new Error('offline'));
      fixture.detectChanges();
      expect(text()).not.toContain('Could not update your Reading List');
      expect(readingListButton().getAttribute('aria-disabled')).not.toBe('true');
    });
  });

  it('shows the story and its comments', () => {
    expect(text()).toContain('Alpha story');
    expect(component.comments.map(c => c.id)).toEqual([10]);
    expect(component.isLiked).toBe(true);
  });

  it('shows the not-found message instead of the previous story for a missing slug', () => {
    params.next({ slug: 'missing' });
    fixture.detectChanges();
    expect(component.errorMessage).toBe('This story could not be found.');
    expect(component.post.id).toBeUndefined();
    expect(component.comments).toEqual([]);
    expect(text()).toContain('This story could not be found.');
    expect(text()).not.toContain('Alpha story');
  });

  it('clears the earlier error and per-story state when moving on to a real story', () => {
    params.next({ slug: 'missing' });
    fixture.detectChanges();
    params.next({ slug: 'b' });
    fixture.detectChanges();
    expect(component.errorMessage).toBe('');
    expect(text()).toContain('Beta story');
    expect(text()).not.toContain('This story could not be found.');
    expect(component.isLiked).toBe(false);
    expect(component.isBookmarked).toBe(false);
  });

  it('ignores replies for a story the reader already left', () => {
    const slowPost = new Subject<Post>();
    const slowComments = new Subject<Comment[]>();
    posts.set('a', () => slowPost);
    comments.set(2, () => slowComments);

    params.next({ slug: 'a' });
    params.next({ slug: 'b' });
    slowPost.next(story(1, 'Alpha story'));
    fixture.detectChanges();
    expect(component.post.id).toBe(2);
    expect(text()).toContain('Beta story');
    expect(text()).not.toContain('Alpha story');

    params.next({ slug: 'missing' });
    slowComments.next([comment(20, 'Beta comment')]);
    fixture.detectChanges();
    expect(component.comments).toEqual([]);
  });

  it('keeps the story draft and explains the comment length limit', () => {
    Object.assign(TestBed.inject(AuthService), { isLoggedIn: () => true });
    Object.assign(TestBed.inject(PostService), {
      commentPost: () => throwError(() => ({ status: 400, error: { error: 'Comment is too long' } })),
    });
    component.newComment = 'x'.repeat(1001);
    component.submitComment();
    expect(component.newComment).toHaveLength(1001);
    expect(component.commentError).toContain('1,000');
  });

  it('retains a new draft and the submitted response when the initial list arrives late', () => {
    const list = new Subject<Comment[]>();
    comments.set(2, () => list);
    params.next({ slug: 'b' });
    const pending = new Subject<Comment>();
    const post = vi.fn(() => pending);
    Object.assign(TestBed.inject(AuthService), { isLoggedIn: () => true });
    Object.assign(TestBed.inject(PostService), { commentPost: post });
    component.newComment = 'Submitted';
    component.submitComment();
    component.submitComment();
    component.newComment = 'Next response';
    pending.next(comment(21, 'Submitted'));
    list.next([comment(20, 'Older')]);
    expect(component.comments.map(row => row.id)).toEqual([21, 20]);
    expect(component.newComment).toBe('Next response');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('shows a failed response and retries without duplicating a late list entry', () => {
    const list = new Subject<Comment[]>();
    comments.set(2, () => list);
    params.next({ slug: 'b' });
    const pending = new Subject<Comment>();
    const post = vi.fn().mockReturnValueOnce(throwError(() => new Error())).mockReturnValue(pending);
    Object.assign(TestBed.inject(AuthService), { isLoggedIn: () => true });
    Object.assign(TestBed.inject(PostService), { commentPost: post });
    component.newComment = 'Draft';
    component.submitComment();
    fixture.detectChanges();
    expect(text()).toContain('Could not post');
    expect(component.newComment).toBe('Draft');
    component.submitComment();
    list.next([comment(21, 'Draft')]);
    pending.next(comment(21, 'Draft'));
    fixture.detectChanges();
    expect(text()).not.toContain('Could not post');
    expect(component.comments.map(row => row.id)).toEqual([21]);
    expect(component.newComment).toBe('');
  });

  function startStoryActions() {
    const pending = new Subject<Comment>();
    Object.assign(TestBed.inject(AuthService), { isLoggedIn: () => true });
    Object.assign(TestBed.inject(PostService), {
      likePost: () => pending.pipe(map(() => ({ success: 'liked' }))),
      toggleBookmark: () => pending,
      commentPost: () => pending,
    });
    Object.assign(TestBed.inject(UserService), { followUser: () => pending });
    component.post.author_id = 7;
    component.newComment = 'On Beta';
    component.submitComment();
    component.toggleLike();
    component.toggleBookmark();
    component.toggleFollow();
    return pending;
  }

  it('keeps late story actions out of another story and its draft', () => {
    params.next({ slug: 'b' });
    const pending = startStoryActions();
    params.next({ slug: 'a' });
    component.newComment = 'Draft on Alpha';
    pending.next(comment(21, 'On Beta'));
    fixture.detectChanges();

    expect(component.newComment).toBe('Draft on Alpha');
    expect(text()).not.toContain('On Beta');
    expect(component.post.likes).toBeUndefined();
    expect(component.isLiked).toBe(true);
    expect(component.isFollowing).toBe(false);
  });

  it('ignores earlier actions even after returning to the same story', () => {
    params.next({ slug: 'b' });
    const pending = startStoryActions();
    params.next({ slug: 'a' });
    params.next({ slug: 'b' });
    pending.next(comment(21, 'On Beta'));

    expect(component.isBookmarked).toBe(false);
    expect(component.isLiked).toBe(false);
    expect(component.isFollowing).toBe(false);
    expect(component.comments).toEqual([]);
  });

  it('applies completed actions while the same story stays open', () => {
    params.next({ slug: 'b' });
    const pending = startStoryActions();
    pending.next(Object.assign(comment(21, 'On Beta'), { bookmarked: true }));
    fixture.detectChanges();

    expect(text()).toContain('On Beta');
    expect(component.newComment).toBe('');
    expect(component.isLiked).toBe(true);
    expect(component.post.likes).toBe(1);
    expect(component.isBookmarked).toBe(true);
    expect(component.isFollowing).toBe(true);
  });

  it('preserves a new comment when the initial comment request fails late', () => {
    const pending = new Subject<Comment[]>();
    comments.set(2, () => pending);
    params.next({ slug: 'b' });
    const added = comment(21, 'New reply');
    component.comments = [added];
    pending.error(new Error('down'));
    expect(component.comments).toEqual([added]);
  });

  it('still shows the story when its comments fail to load', () => {
    comments.set(2, () => throwError(() => new Error('down')));
    params.next({ slug: 'b' });
    fixture.detectChanges();
    expect(text()).toContain('Beta story');
    expect(component.comments).toEqual([]);
    expect(component.errorMessage).toBe('');
  });

  describe('story sharing', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    it('ignores a delayed copy after leaving and returning to the same story', async () => {
      let complete: () => void = () => undefined;
      const pending = new Promise<void>(resolve => { complete = resolve; });
      vi.stubGlobal('navigator', { clipboard: { writeText: () => pending } });
      const copy = component.sharePost();
      params.next({ slug: 'b' });
      params.next({ slug: 'a' });
      complete();
      await copy;
      fixture.detectChanges();
      expect(text()).not.toContain('Copied!');
    });

    it('clears an existing confirmation when reading a different story', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      await component.sharePost();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledWith(window.location.href);
      expect(text()).toContain('Copied!');
      params.next({ slug: 'b' });
      fixture.detectChanges();
      expect(text()).not.toContain('Copied!');
    });

    it('explains how to copy manually and clears the message on retry', async () => {
      vi.stubGlobal('navigator', {});
      await component.sharePost();
      fixture.detectChanges();
      expect(text()).toContain('address bar');
      const writeText = vi.fn().mockRejectedValueOnce(new Error('Denied')).mockResolvedValueOnce(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      await component.sharePost();
      fixture.detectChanges();
      expect(text()).toContain('address bar');
      await component.sharePost();
      fixture.detectChanges();
      expect(text()).not.toContain('address bar');
      expect(text()).toContain('Copied!');
    });

    it('gives a second successful copy its own confirmation interval', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.resolve() } });
      await component.sharePost();
      vi.advanceTimersByTime(1500);
      await component.sharePost();
      vi.advanceTimersByTime(500);
      expect(component.shareCopied).toBe(true);
      vi.advanceTimersByTime(1500);
      expect(component.shareCopied).toBe(false);
    });
  });

  describe('story likes', () => {
    beforeEach(() => {
      params.next({ slug: 'b' });
      Object.assign(component.authService, { isLoggedIn: () => true });
    });

    it('keeps both story like buttons in sync through a delayed response', () => {
      const request = new Subject();
      const likePost = vi.fn(() => request);
      Object.assign(TestBed.inject(PostService), { likePost });
      fixture.detectChanges();
      const buttons = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('button[aria-disabled]'))
        .filter(button => button.querySelector('.bi-heart'));
      expect(buttons).toHaveLength(2);
      buttons[1].click();
      buttons[0].click();
      fixture.detectChanges();
      expect(likePost).toHaveBeenCalledTimes(1);
      expect(buttons.map(b => b.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
      request.next({ success: 'liked', likes: 8 });
      request.complete();
      fixture.detectChanges();
      expect(buttons.map(b => b.getAttribute('aria-disabled'))).toEqual(['false', 'false']);
      expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'true']);
    });

    it('blocks a second toggle while a previous visit is still saving', () => {
      const request = new Subject();
      const likePost = vi.fn(() => request);
      Object.assign(TestBed.inject(PostService), { likePost });
      component.toggleLike();
      params.next({ slug: 'a' });
      params.next({ slug: 'b' });
      component.toggleLike();
      expect(likePost).toHaveBeenCalledTimes(1);
      request.next({ success: 'liked', likes: 8 });
      request.complete();
      expect(component.isLiked).toBe(false);
      component.toggleLike();
      expect(likePost).toHaveBeenCalledTimes(2);
    });

    it('uses the confirmed state and count even when another tab already liked the story', () => {
      Object.assign(TestBed.inject(PostService), { likePost: () => of({ success: 'unliked', likes: 7 }) });
      component.toggleLike();
      expect(component.isLiked).toBe(false);
      expect(component.post.likes).toBe(7);
    });

    it('ignores repeated activation until the server responds and permits retry after failure', () => {
      const pending = new Subject();
      const likePost = vi.fn().mockReturnValueOnce(pending).mockReturnValue(of({ success: 'liked', likes: 3 }));
      Object.assign(TestBed.inject(PostService), { likePost });
      component.toggleLike();
      component.toggleLike();
      expect(likePost).toHaveBeenCalledTimes(1);
      pending.error(new Error('offline'));
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Could not update');
      component.toggleLike();
      fixture.detectChanges();
      expect(component.isLiked).toBe(true);
      expect(component.post.likes).toBe(3);
      expect(fixture.nativeElement.textContent).not.toContain('Could not update');
    });
  });
});
