import { finalize } from 'rxjs';
import { Post } from '../models/post';
import { PostService } from '../services/post.service';

export class StoryLikes {
  // Scope pending writes and failures to the rendered story, even across navigation.
  readonly pending = new WeakSet<Post>();
  readonly failed = new WeakSet<Post>();

  toggle(post: Post, service: PostService): void {
    if (!post.id || this.pending.has(post)) return;
    this.pending.add(post);
    this.failed.delete(post);
    service.likePost(post.id).pipe(finalize(() => this.pending.delete(post))).subscribe({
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
