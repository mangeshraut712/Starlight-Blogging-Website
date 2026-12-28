import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef, inject, ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { finalize, Subscription } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { AuthService } from 'src/app/services/auth.service';
import { ActivatedRoute } from '@angular/router';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-homepage-posts',
  standalone: false,
  templateUrl: './homepage-posts.component.html',
  styleUrls: ['./homepage-posts.component.css']
})
export class HomepagePostsComponent implements OnInit, OnDestroy {
  private request?: Subscription;
  private readonly pageSize = 12;
  loadFailed = false;
  posts: Post[] = [];
  isLoading = false;
  isLoadingMore = false;
  sortOption = 'newest';
  isMyPostsRoute = false;
  page = 1;
  hasMore = false;
  total = 0;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private postService: PostService,
    private authService: AuthService,
    private changeDetector: ChangeDetectorRef,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.postService.deletedPost$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => { this.onPostDeleted(id); });

    this.route.data.subscribe(data => {
      this.isMyPostsRoute = data['onlyUserPosts'] === true;
    });
    this.loadPosts(true);
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  loadPosts(reset = false): void {
    this.request?.unsubscribe();
    this.loadFailed = false;
    if (reset) {
      this.page = 1;
      this.posts = [];
      this.hasMore = false;
      this.total = 0;
    }
    this.isLoading = reset;
    this.isLoadingMore = !reset;

    const finish = () => {
      this.isLoading = false;
      this.isLoadingMore = false;
      this.changeDetector.markForCheck();
    };
    const failed = () => { this.loadFailed = true; };

    if (this.isMyPostsRoute) {
      this.request = this.postService.getUserPosts().pipe(finalize(finish)).subscribe({
        next: (response) => {
          this.posts = this.sortPosts(response);
          this.total = response.length;
          this.hasMore = false;
        },
        error: failed
      });
      return;
    }

    const requestedPage = reset ? 1 : this.page + 1;
    this.request = this.postService.getPostsPaginated(requestedPage, this.pageSize, this.sortOption).pipe(finalize(finish)).subscribe({
      next: (response) => {
        this.page = requestedPage;
        const visible = new Set(this.posts.map(post => post.id));
        this.posts = [...this.posts, ...response.posts.filter(post => !visible.has(post.id))];
        this.hasMore = response.has_more;
        this.total = response.total;
      },
      error: failed
    });
  }

  loadMore(): void {
    if (!this.hasMore || this.isLoadingMore) return;
    this.loadPosts(false);
  }

  sortPosts(posts: Post[]): Post[] {
    const sorted = [...posts];
    switch (this.sortOption) {
      case 'newest': return sorted.sort((a, b) => new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime());
      case 'oldest': return sorted.sort((a, b) => new Date(a.created_at!).getTime() - new Date(b.created_at!).getTime());
      case 'most_liked': return sorted.sort((a, b) => (b.likes || 0) - (a.likes || 0));
      case 'least_liked': return sorted.sort((a, b) => (a.likes || 0) - (b.likes || 0));
      case 'alphabetical': return sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      default: return sorted;
    }
  }

  onSortChange(): void {
    this.loadPosts(true);
  }

  onPostDeleted(postId: number): void {
    if (this.isLoading) {
      this.loadPosts(true);
      return;
    }
    if (!this.posts.some(post => post.id === postId)) return;
    this.posts = this.posts.filter(post => post.id !== postId);
    this.total = Math.max(0, this.total - 1);
    if (this.hasMore) {
      // Removing a story shifts the server offsets. Refill the partial page
      // before advancing, cancelling any request based on the old positions.
      this.page = Math.floor(this.posts.length / this.pageSize);
      this.loadPosts(false);
    }
  }

  trackByPost(index: number, post: Post): number {
    return post.id!;
  }
}
