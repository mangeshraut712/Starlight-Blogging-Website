import { Component, ChangeDetectionStrategy, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, merge, of, Subject, switchMap } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-community-label',
  standalone: false,
  templateUrl: './community-label.component.html',
  styleUrls: ['./community-label.component.css']
})
export class CommunityLabelComponent implements OnInit {
  label = '';
  posts: Post[] = [];
  isLoading = false;
  loadFailed = false;
  private readonly retry$ = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private route: ActivatedRoute,
    private postService: PostService
  ) {}

  private onPostDeleted(id: number): void {
    if (this.isLoading) {
      this.retry$.next();
      return;
    }
    this.posts = this.posts.filter(post => post.id !== id);
  }

  ngOnInit(): void {
    this.postService.deletedPost$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(id => { this.onPostDeleted(id); });

    // switchMap cancels the request for a community the reader already left, and a
    // retry re-runs the current community through the same pipeline.
    merge(
      this.route.params.pipe(map(params => params['label'] as string)),
      this.retry$.pipe(map(() => this.label))
    ).pipe(
      switchMap(label => {
        this.label = label;
        this.posts = [];
        this.isLoading = true;
        this.loadFailed = false;
        return this.postService.getPostsByLabel(label).pipe(
          catchError(() => {
            this.loadFailed = true;
            return of([] as Post[]);
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(posts => {
      this.posts = posts;
      this.isLoading = false;
    });
  }

  retry(): void {
    if (!this.isLoading) this.retry$.next();
  }
}
