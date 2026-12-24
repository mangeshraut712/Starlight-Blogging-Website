import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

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
});
