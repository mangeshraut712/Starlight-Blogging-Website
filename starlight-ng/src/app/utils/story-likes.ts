import { finalize } from 'rxjs';
import { Post } from '../models/post';
import { PostService } from '../services/post.service';

export class StoryLikes {
  // Block repeat writes across visits, but keep errors on the original view.
  private readonly pending = new Set<number>();
  readonly failed = new WeakSet<Post>();

  isPending(post: Post): boolean {
    return !!post.id && this.pending.has(post.id);
  }

  toggle(post: Post, service: PostService): void {
    const id = post.id;
    if (!id || this.pending.has(id)) return;
    this.pending.add(id);
    this.failed.delete(post);
    service.likePost(id).pipe(finalize(() => this.pending.delete(id))).subscribe({
      next: ({ success, likes }) => {
        const liked = success === 'liked';
        // Older API deployments only return the action.
        const delta = Number(liked) - Number(!!post.is_liked);
        post.likes = likes ?? Math.max(0, (post.likes ?? 0) + delta);
        post.is_liked = liked;
      },
      error: () => this.failed.add(post),
    });
  }
}
