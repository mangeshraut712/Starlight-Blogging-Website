import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, EMPTY, of, switchMap } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { DataService } from 'src/app/services/data.service';
import { MetaService } from 'src/app/services/meta.service';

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
  communityList: string[] = [];
  results: Post[] = [];
  isLoading = false;
  hasSearched = false;
  searchFailed = false;
  resultCount = 0;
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

  ngOnInit(): void {
    this.route.queryParams.pipe(
      switchMap(params => {
        this.query = params['q'] || '';
        this.labelFilter = params['label'] || '';
        if (this.query || this.labelFilter) {
          return this.runSearch();
        }

        this.results = [];
        this.resultCount = 0;
        this.hasSearched = false;
        this.searchFailed = false;
        this.isLoading = false;
        this.changeDetector.markForCheck();
        return EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(response => this.showResults(response));
  }

  retrySearch(): void {
    if (this.isLoading) return;
    this.runSearch().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(response => this.showResults(response));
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

  private runSearch() {
    this.isLoading = true;
    this.hasSearched = true;
    this.searchFailed = false;
    this.changeDetector.markForCheck();
    this.metaService.setPageMeta({
      title: this.query ? `Search: ${this.query}` : 'Search',
      description: 'Find stories on StarLight',
      type: 'website'
    });

    return this.postService.searchPosts(this.query.trim(), this.labelFilter).pipe(
      // A failed request is not the same as "no posts found": say so and offer a retry.
      catchError(() => {
        this.searchFailed = true;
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
