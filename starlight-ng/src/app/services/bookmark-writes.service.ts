import { inject, Injectable } from '@angular/core';
import { catchError, defaultIfEmpty, finalize, map, Observable, of, shareReplay, take } from 'rxjs';
import { PostService } from './post.service';

@Injectable({ providedIn: 'root' })
export class BookmarkWrites {
  private readonly posts = inject(PostService);
  private readonly pending = new Map<string, Observable<boolean | null>>();

  // A read started during a write can return an older snapshot after the write finishes.
  snapshot() {
    return new Map(this.pending);
  }

  start(key: string, id: number, desired: boolean) {
    const existing = this.pending.get(key);
    if (existing) return existing;

    const result = this.posts.toggleBookmark(id, desired).pipe(
      take(1),
      map(response => response?.bookmarked === desired ? desired : null),
      defaultIfEmpty(null),
      catchError(() => of(null)),
      finalize(() => this.pending.delete(key)),
      // Page teardown detaches its observer without cancelling the one-shot HTTP request.
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.pending.set(key, result);
    return result;
  }
}
