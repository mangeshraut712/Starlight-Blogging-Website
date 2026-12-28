import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, of, Subscription, switchMap } from 'rxjs';
import { User } from 'src/app/models/user';
import { Post } from 'src/app/models/post';
import { FollowResult, UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';
import { tap } from 'rxjs/operators';
import { PostService } from 'src/app/services/post.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-author-profile',
  standalone: false,
  templateUrl: './author-profile.component.html',
  styleUrls: ['./author-profile.component.css']
})
export class AuthorProfileComponent implements OnInit, OnDestroy {
  author?: User;
  posts: Post[] = [];
  username = '';
  isLoading = true;
  isFollowing = false;
  followFailed = false;
  private readonly pendingFollows = new Set<number>();
  // A returning profile request can carry a snapshot taken before a write finished.
  private readonly changesDuringLoad = new Map<number, FollowResult>();
  notFound = false;
  page = 1;
  hasMore = false;
  isLoadingMore = false;
  loadMoreFailed = false;
  private moreRequest?: Subscription;
  private readonly destroyRef = inject(DestroyRef);

  private readonly postService = inject(PostService);
  private readonly likesDuringRead = new Map<number, number>();

  constructor(
    private route: ActivatedRoute,
    private userService: UserService,
    private authService: AuthService,
    private metaService: MetaService
  ) {}

  ngOnInit(): void {
    this.postService.likeCount$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ id, likes }) => {
      const visible = this.posts.find(post => post.id === id);
      if (visible) visible.likes = likes;
      if (this.isLoading || this.isLoadingMore) this.likesDuringRead.set(id, likes);
    });

    // switchMap drops the previous author's responses when the route changes, so a
    // slow reply for one author can never overwrite the page of the next.
    this.route.params.pipe(
      switchMap(params => {
        this.username = params['username'];
        this.startLoading();
        return this.userService.getAuthor(this.username).pipe(
          switchMap(author => {
            this.showAuthor(author);
            return this.readPosts().pipe(
              catchError(() => of(null))
            );
          }),
          catchError(error => {
            this.notFound = error?.status === 404;
            return of(null);
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(res => {
      this.posts = res?.posts ?? [];
      // Page zero means no page has succeeded yet. Retrying requests page one.
      this.page = res?.page ?? 0;
      this.loadMoreFailed = !!this.author && !res;
      this.hasMore = !!res?.has_more;
      this.isLoading = false;
    });
  }

  /** The author endpoint returns 12 stories per page; fetch the next page on request. */
  loadMore(): void {
    if ((!this.hasMore && !this.loadMoreFailed) || this.isLoadingMore || this.isLoading) return;
    this.isLoadingMore = true;
    this.loadMoreFailed = false;
    this.moreRequest?.unsubscribe();
    this.moreRequest = this.readPosts(this.page + 1).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: res => {
        const seen = new Set(this.posts.map(post => post.id));
        this.posts = [...this.posts, ...res.posts.filter(post => !seen.has(post.id))];
        this.page = res.page;
        this.hasMore = res.has_more;
        this.isLoadingMore = false;
      },
      error: () => {
        this.loadMoreFailed = true;
        this.isLoadingMore = false;
      }
    });
  }

  private readPosts(page = 1) {
    // A write can finish after the server took this page's snapshot. Never replay
    // that count over a later request, even on a retry or a return to this author.
    this.likesDuringRead.clear();
    return this.userService.getAuthorPosts(this.username, page).pipe(
      tap(result => {
        for (const post of result.posts) {
          const likes = post.id === undefined ? undefined : this.likesDuringRead.get(post.id);
          if (likes !== undefined) post.likes = likes;
        }
        this.likesDuringRead.clear();
      })
    );
  }

  ngOnDestroy(): void {
    this.metaService.resetMeta();
  }

  get canFollow(): boolean {
    const uid = Number(this.authService.getUid());
    return this.authService.isLoggedIn() && !!this.author?.id && this.author.id !== uid;
  }

  private startLoading(): void {
    // Clear the previous author so their profile never shows under another username, and
    // cancel any next-page request from the previous visit (even to the same author).
    this.moreRequest?.unsubscribe();
    this.moreRequest = undefined;
    this.isLoading = true;
    this.changesDuringLoad.clear();
    this.notFound = false;
    this.followFailed = false;
    this.metaService.resetMeta();
    this.author = undefined;
    this.posts = [];
    this.isFollowing = false;
    this.page = 1;
    this.hasMore = false;
    this.isLoadingMore = false;
    this.loadMoreFailed = false;
  }

  private showAuthor(author: User): void {
    this.author = author;
    this.isFollowing = !!author.is_following;
    const completed = author.id && this.changesDuringLoad.get(author.id);
    if (completed && completed.following !== this.isFollowing) this.applyFollow(completed);
    this.changesDuringLoad.clear();
    this.metaService.setPageMeta({
      title: `${author.first} ${author.last}`,
      description: author.bio || `Stories by ${author.first} ${author.last} on StarLight`
    });
  }

  private applyFollow({ following, follower_count }: FollowResult): void {
    if (!this.author || this.isFollowing === following) return;
    this.isFollowing = following;
    const count = this.author.follower_count ?? 0;
    this.author.follower_count = follower_count ?? Math.max(0, count + (following ? 1 : -1));
  }

  get followPending(): boolean {
    return !!this.author?.id && this.pendingFollows.has(this.author.id);
  }

  toggleFollow(): void {
    const id = this.author?.id;
    if (!this.canFollow || !id || this.followPending) return;

    const following = !this.isFollowing;
    this.followFailed = false;
    this.pendingFollows.add(id);
    // Let the write finish across navigation, but only update the matching profile.
    this.userService.followUser(id, following, true).pipe(
      finalize(() => this.pendingFollows.delete(id))
    ).subscribe({
      next: result => {
        if (this.destroyRef.destroyed) return;
        if (this.author?.id === id) this.applyFollow(result);
        else if (!this.author && this.isLoading) this.changesDuringLoad.set(id, result);
      },
      error: () => {
        if (!this.destroyRef.destroyed && this.author?.id === id) this.followFailed = true;
      }
    });
  }
}
