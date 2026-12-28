import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, of, Subscription, switchMap } from 'rxjs';
import { User } from 'src/app/models/user';
import { Post } from 'src/app/models/post';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';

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
  notFound = false;
  page = 1;
  hasMore = false;
  isLoadingMore = false;
  loadMoreFailed = false;
  private moreRequest?: Subscription;
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private route: ActivatedRoute,
    private userService: UserService,
    private authService: AuthService,
    private metaService: MetaService
  ) {}

  ngOnInit(): void {
    // switchMap drops the previous author's responses when the route changes, so a
    // slow reply for one author can never overwrite the page of the next.
    this.route.params.pipe(
      switchMap(params => {
        this.username = params['username'];
        this.startLoading();
        return this.userService.getAuthor(this.username).pipe(
          switchMap(author => {
            this.showAuthor(author);
            return this.userService.getAuthorPosts(this.username).pipe(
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
    this.moreRequest = this.userService.getAuthorPosts(this.username, this.page + 1).pipe(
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
    this.notFound = false;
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
    this.metaService.setPageMeta({
      title: `${author.first} ${author.last}`,
      description: author.bio || `Stories by ${author.first} ${author.last} on StarLight`
    });
  }

  toggleFollow(): void {
    if (!this.canFollow || !this.author?.id) return;
    this.userService.followUser(this.author.id, !this.isFollowing).subscribe({
      next: () => this.isFollowing = !this.isFollowing
    });
  }
}
