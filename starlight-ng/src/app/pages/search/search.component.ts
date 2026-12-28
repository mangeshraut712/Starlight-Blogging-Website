import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { catchError, EMPTY, map, merge, of, Subject, switchMap, tap } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { DataService } from 'src/app/services/data.service';
import { MetaService } from 'src/app/services/meta.service';

type SearchFilters = Readonly<{ query: string; label: string }>;

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-search',
  standalone: false,
  templateUrl: './search.component.html',
  styleUrls: ['./search.component.css']
})
export class SearchComponent implements OnInit, OnDestroy {
  query = '';
  labelFilter = '';
  submitted: SearchFilters = { query: '', label: '' };
  communityList: string[] = [];
  results: Post[] = [];
  isLoading = false;
  hasSearched = false;
  searchFailed = false;
  searchErrorMessage = '';
  canRetry = false;
  resultCount = 0;
  private readonly retry$ = new Subject<void>();
  private lastParams: Params = {};
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(
    private postService: PostService,
    private dataService: DataService,
    private route: ActivatedRoute,
    private router: Router,
    private metaService: MetaService
  ) {
    this.communityList = this.dataService.communityList;
  }

  private onPostDeleted(id: number): void {
    if (this.isLoading) {
      this.retry$.next();
      return;
    }
    this.results = this.results.filter(post => post.id !== id);
    this.resultCount = this.results.length;
  }

  ngOnInit(): void {
    this.postService.deletedPost$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => { this.onPostDeleted(id); });

    // Retries go through the same switchMap as URL changes, so a newer search always
    // cancels an older one and a retry re-runs the URL's search, not edited form input.
    merge(
      this.route.queryParams.pipe(tap(params => { this.lastParams = params; })),
      this.retry$.pipe(map(() => this.lastParams))
    ).pipe(
      switchMap(params => {
        this.query = typeof params['q'] === 'string' ? params['q'].trim() : '';
        this.labelFilter = typeof params['label'] === 'string' ? params['label'].trim() : '';
        this.submitted = { query: this.query, label: this.labelFilter };
        this.metaService.setPageMeta({
          title: this.query ? `Search: ${this.query}` : 'Search',
          description: 'Find stories on StarLight',
          type: 'website'
        });
        if (this.query || this.labelFilter) {
          return this.runSearch(this.submitted);
        }

        this.results = [];
        this.resultCount = 0;
        this.hasSearched = false;
        this.searchFailed = false;
        this.searchErrorMessage = '';
        this.canRetry = false;
        this.isLoading = false;
        this.changeDetector.markForCheck();
        return EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(response => this.showResults(response));
  }

  retrySearch(): void {
    if (this.isLoading || !this.canRetry) return;
    this.retry$.next();
  }

  private showResults(response: {results: Post[]; count: number}): void {
    this.results = response.results;
    this.resultCount = response.count;
    this.isLoading = false;
    this.changeDetector.markForCheck();
  }

  ngOnDestroy(): void {
    this.metaService.resetMeta();
  }

  search(): void {
    if (!this.query.trim() && !this.labelFilter) {
      return;
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.query.trim() || null,
        label: this.labelFilter || null
      },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private runSearch(submitted: SearchFilters) {
    this.isLoading = true;
    this.hasSearched = true;
    this.searchFailed = false;
    this.searchErrorMessage = '';
    this.canRetry = false;
    this.changeDetector.markForCheck();
    return this.postService.searchPosts(submitted.query, submitted.label).pipe(
      // A failed request is not the same as "no posts found": say so and offer a retry.
      catchError((error: { status?: number }) => {
        this.searchFailed = true;
        if (error?.status === 400) {
          // The API rejects the query itself (for example over 200 characters); retrying won't help.
          this.searchErrorMessage = "That search couldn't be run. Check your search terms and filters.";
          this.canRetry = false;
        } else if (error?.status === 429) {
          this.searchErrorMessage = 'Too many searches in a short time. Wait a moment, then try again.';
          this.canRetry = true;
        } else {
          this.searchErrorMessage = "We couldn't reach the server. Your search wasn't run.";
          this.canRetry = true;
        }
        return of({results: [] as Post[], count: 0});
      })
    );
  }

  clearSearch(): void {
    this.router.navigate(['/search']);
  }

  trackByPost(index: number, post: Post): number {
    return post.id;
  }
}
