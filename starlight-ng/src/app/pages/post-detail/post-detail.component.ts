import { commentErrorMessage } from 'src/app/utils/comment-error';
import { afterNextRender, ChangeDetectorRef, Injector, Component, DestroyRef, OnDestroy, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, EMPTY, filter, Observable, of, switchMap } from 'rxjs';
import { SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Post } from 'src/app/models/post';
import { Comment } from 'src/app/models/comment';
import { PostService } from 'src/app/services/post.service';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';
import { BookmarkWrites } from 'src/app/services/bookmark-writes.service';

function stripTags(value: string): string {
  let out = "";
  let inTag = false;
  for (const ch of value) {
    if (ch === "<") inTag = true;
    else if (ch === ">") inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}


@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-post-detail',
  standalone: false,
  templateUrl: './post-detail.component.html',
  styleUrls: ['./post-detail.component.css']
})
export class PostDetailComponent implements OnInit, OnDestroy {
  post: Post = new Post();
  comments: Comment[] = [];
  newComment = '';
  postingComment = false;
  commentError = '';
  isLoading = true;
  isLiked = false;
  isBookmarked = false;
  isFollowing = false;
  errorMessage = '';
  readingProgress = 0;
  safeContent = '';
  shareCopied = false;
  shareFailed = false;
  private shareAttempt = 0;
  private shareTimer?: number;
  private storyVersion = 0;
  private readonly writes = inject(BookmarkWrites);
  bookmarkPending = false;
  bookmarkFailed = false;
  private readonly injector = inject(Injector);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private postService: PostService,
    private userService: UserService,
    public authService: AuthService,
    private metaService: MetaService,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    window.addEventListener('scroll', this.onScroll);
    // The router reuses this component when only the slug changes (for example Back and
    // Forward between stories), so each navigation resets the page, and switchMap drops
    // replies for the story the reader already left.
    this.route.params.pipe(
      switchMap(params => {
        const slug = params['slug'];
        if (!slug) return EMPTY;
        this.resetStory();
        const reader = this.authService.getUid();
        const writes = this.writes.snapshot();
        return this.postService.getPostBySlug(slug).pipe(
          switchMap(post => {
            this.showPost(post);
            const pending = writes.get(`${reader}:${post.id}`);
            if (pending && reader === this.authService.getUid()) this.watchBookmark(pending, false);
            return post.id
              ? this.postService.getPostComments(post.id).pipe(catchError(() => EMPTY))
              : of([] as Comment[]);
          }),
          catchError(() => {
            this.errorMessage = 'This story could not be found.';
            this.isLoading = false;
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(comments => {
      // Responses posted during the initial read may be missing from its snapshot.
      const loaded = new Set(comments.map(comment => comment.id));
      this.comments = [...this.comments.filter(comment => !loaded.has(comment.id)), ...comments];
    });
  }

  ngOnDestroy(): void {
    this.resetShare();
    window.removeEventListener('scroll', this.onScroll);
    this.metaService.resetMeta();
  }

  onScroll = (): void => {
    const doc = document.documentElement;
    const scrollTop = doc.scrollTop || document.body.scrollTop;
    const scrollHeight = doc.scrollHeight - doc.clientHeight;
    this.readingProgress = scrollHeight > 0 ? Math.min(100, (scrollTop / scrollHeight) * 100) : 0;
  };

  private resetStory(): void {
    this.storyVersion++;
    this.bookmarkPending = false;
    this.bookmarkFailed = false;
    this.resetShare();
    this.metaService.resetMeta();
    this.isLoading = true;
    this.errorMessage = '';
    this.post = new Post();
    this.comments = [];
    this.newComment = '';
    this.postingComment = false;
    this.commentError = '';
    this.safeContent = '';
    this.isLiked = false;
    this.isBookmarked = false;
    this.isFollowing = false;
    this.readingProgress = 0;
  }

  private showPost(post: Post): void {
    this.post = post;
    this.safeContent = this.sanitizer.sanitize(SecurityContext.HTML, post.content || '') || '';
    this.isBookmarked = !!post.is_bookmarked;
    this.isFollowing = !!post.is_following_author;
    this.isLiked = !!post.is_liked;
    this.metaService.setPageMeta({
      title: post.title || 'Story',
      description: post.excerpt || '',
      author: post.author_name
    });
    this.isLoading = false;
    // The router may preserve the offset without emitting another scroll event.
    afterNextRender(() => {
      if (this.post !== post) return;
      this.onScroll();
      this.changeDetector.markForCheck();
    }, { injector: this.injector });
  }

  getReadingTime(): number {
    if (this.post.reading_minutes) {
      return this.post.reading_minutes;
    }
    const text = stripTags(this.post.content || '');
    const words = text.trim().split(/\s+/).filter(w => w.length > 0).length;
    return Math.max(1, Math.ceil(words / 200));
  }

  // Let writes finish, but only update the visit that started them, even on Back.
  private forCurrentStory<T>(request: Observable<T>): Observable<T> {
    const version = this.storyVersion;
    return request.pipe(filter(() => version === this.storyVersion));
  }

  toggleLike(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    if (!this.post.id) return;
    this.forCurrentStory(this.postService.likePost(this.post.id)).subscribe({
      next: () => {
        this.isLiked = !this.isLiked;
        this.post.likes = (this.post.likes || 0) + (this.isLiked ? 1 : -1);
      }
    });
  }

  submitComment(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    const draft = this.newComment;
    if (!draft.trim() || !this.post.id || this.postingComment) return;
    const version = this.storyVersion;
    this.postingComment = true;
    this.commentError = '';
    this.forCurrentStory(this.postService.commentPost(this.post.id, draft.trim())).subscribe({
      next: (comment: Comment) => {
        this.postingComment = false;
        if (!this.comments.some(row => row.id === comment.id)) this.comments.unshift(comment);
        if (this.newComment === draft) this.newComment = '';
      },
      error: error => {
        if (version !== this.storyVersion) return;
        this.postingComment = false;
        this.commentError = commentErrorMessage(error, 'Could not post your response. Please try again.');
      }
    });
  }

  private resetShare(): void {
    this.shareAttempt++;
    window.clearTimeout(this.shareTimer);
    this.shareCopied = false;
    this.shareFailed = false;
  }

  async sharePost(): Promise<void> {
    this.resetShare();
    const attempt = this.shareAttempt;
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      if (attempt !== this.shareAttempt || window.location.href !== url) return;
      this.shareFailed = true;
      this.changeDetector.markForCheck();
      return;
    }

    // The router can reuse this view while the clipboard request is pending.
    if (attempt !== this.shareAttempt || window.location.href !== url) return;
    this.shareCopied = true;
    this.changeDetector.markForCheck();
    this.shareTimer = window.setTimeout(() => {
      this.shareCopied = false;
      this.changeDetector.markForCheck();
    }, 2000);
  }

  toggleBookmark(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    const id = this.post.id;
    if (!id || this.bookmarkPending) return;

    this.bookmarkFailed = false;
    const key = `${this.authService.getUid()}:${id}`;
    this.watchBookmark(this.writes.start(key, id, !this.isBookmarked), true);
  }

  private watchBookmark(result: Observable<boolean | null>, initiatedHere: boolean): void {
    const version = this.storyVersion;
    const reader = this.authService.getUid();
    this.bookmarkPending = true;
    result.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(saved => {
      if (version !== this.storyVersion) return;
      this.bookmarkPending = false;
      if (reader === this.authService.getUid()) {
        if (saved !== null) this.isBookmarked = saved;
        else if (initiatedHere) this.bookmarkFailed = true;
      }
      this.changeDetector.markForCheck();
    });
  }

  toggleFollow(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    if (!this.post.author_id || this.post.author_id === Number(this.authService.getUid())) return;
    const next = !this.isFollowing;
    this.forCurrentStory(this.userService.followUser(this.post.author_id, next)).subscribe({
      next: () => this.isFollowing = next
    });
  }

  goToAuthor(): void {
    if (this.post.author_username) {
      this.router.navigate(['/author', this.post.author_username]);
    }
  }

  isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }
}
