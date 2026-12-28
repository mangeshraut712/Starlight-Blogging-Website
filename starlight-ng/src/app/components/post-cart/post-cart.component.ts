import { commentErrorMessage } from 'src/app/utils/comment-error';
import { Component, EventEmitter, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { PopUpComponent } from '../pop-up/pop-up.component';
import { Router } from '@angular/router';
import { Post } from 'src/app/models/post';
import { Comment } from 'src/app/models/comment';
import { PostService } from 'src/app/services/post.service';
import { AuthService } from 'src/app/services/auth.service';
import { absoluteAppUrl } from 'src/app/utils/app-url';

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
  selector: 'app-post-cart',
  standalone: false,
  templateUrl: './post-cart.component.html',
  styleUrls: ['./post-cart.component.css']
})
export class PostCartComponent {
  @Input() currentPost: Post;
  @Output() postDeleted = new EventEmitter<number>();

  isLiked = false;
  seeComments = false;
  comments: Comment[] = [];
  newComment: Comment;
  successMessage = '';
  shareErrorMessage = '';
  private shareAttempt = 0;
  editingCommentId: number | null = null;
  editingCommentText = '';
  commentsLoaded = false;
  loadingComments = false;
  commentsUnavailable = false;
  postingComment = false;
  savingCommentId: number | null = null;
  replyError = '';
  editError = '';
  private editSession = 0;

  constructor(
    private dialogRef: MatDialog,
    private postService: PostService,
    private router: Router,
    public authService: AuthService
  ) {
    this.comments = [];
    this.newComment = new Comment();
    this.currentPost = new Post();
  }

  ngOnInit(): void {
    this.isLiked = !!this.currentPost?.is_liked;
  }

  get displayCommentCount(): number {
    return this.commentsLoaded ? this.comments.length : (this.currentPost.comment_count || 0);
  }

  get postLink(): string[] {
    return this.currentPost.slug ? ['/post', this.currentPost.slug] : ['/post', String(this.currentPost.id)];
  }

  get authorLink(): string[] | null {
    const username = this.currentPost.author_username;
    return username ? ['/author', username] : null;
  }

  getPostComments(): void {
    const postId = this.currentPost.id;
    if (this.loadingComments || postId == null) return;
    this.loadingComments = true;
    this.commentsUnavailable = false;
    this.postService.getPostComments(postId).subscribe({
      next: comments => {
        this.loadingComments = false;
        this.comments = comments;
        this.commentsLoaded = true;
      },
      error: () => {
        this.loadingComments = false;
        this.commentsUnavailable = true;
      }
    });
  }

  getExcerpt(): string {
    if (this.currentPost.excerpt) return this.currentPost.excerpt;
    const text = stripTags(this.currentPost.content || '');
    return text.length > 180 ? text.slice(0, 180) + '...' : text;
  }

  deletePost(post: Post): void {
    const dialog = this.dialogRef.open(PopUpComponent, {
      data: { message: 'Are you sure you want to delete this post?' }
    });
    dialog.afterClosed().subscribe(result => {
      if (result && post.id) {
        this.postService.deletePost(post.id).subscribe({
          next: () => this.postDeleted.emit(post.id),
          error: (err) => console.error('Delete failed', err)
        });
      }
    });
  }

  isOwnPost(): boolean {
    const uid = Number(this.authService.getUid());
    return !!uid && uid === this.currentPost.author_id;
  }

  editPost(): void {
    this.router.navigate(['/edit-post', this.currentPost.id]);
  }

  showComments(): void {
    this.seeComments = !this.seeComments;
    if (this.seeComments && !this.commentsLoaded && this.currentPost.id) {
      this.getPostComments();
    }
  }

  submitComment(): void {
    const draft = this.newComment.body;
    if (!draft?.trim() || !this.currentPost.id || this.postingComment || this.loadingComments || this.commentsUnavailable) return;
    this.postingComment = true;
    this.replyError = '';
    this.postService.commentPost(this.currentPost.id, draft.trim()).subscribe({
      next: (comment: Comment) => {
        this.postingComment = false;
        this.comments.unshift(comment);
        if (this.newComment.body === draft) this.newComment.body = '';
      },
      error: error => {
        this.postingComment = false;
        this.replyError = commentErrorMessage(error, 'Could not post your response. Please try again.');
      }
    });
  }

  toggleLike(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    this.postService.likePost(this.currentPost.id!).subscribe({
      next: () => {
        this.isLiked = !this.isLiked;
        this.currentPost.likes = (this.currentPost.likes || 0) + (this.isLiked ? 1 : -1);
      }
    });
  }

  async sharePost(): Promise<void> {
    const slug = this.currentPost.slug || this.currentPost.id;
    if (!slug) return;
    const attempt = ++this.shareAttempt;
    this.successMessage = '';
    this.shareErrorMessage = '';
    try {
      await navigator.clipboard.writeText(absoluteAppUrl(`/post/${slug}`));
      if (attempt !== this.shareAttempt) return;
      this.successMessage = 'Link copied!';
    } catch {
      if (attempt !== this.shareAttempt) return;
      this.shareErrorMessage = 'Could not copy the link. Please try again.';
    }
    setTimeout(() => {
      if (attempt === this.shareAttempt) {
        this.successMessage = '';
        this.shareErrorMessage = '';
      }
    }, 2000);
  }

  commentKey(_index: number, comment: Comment): number | Comment {
    return comment.id ?? comment;
  }

  editComment(comment: Comment): void {
    this.editSession++;
    this.editError = '';
    this.editingCommentId = comment.id!;
    this.editingCommentText = comment.body;
  }

  cancelEdit(): void {
    this.editSession++;
    this.editError = '';
    this.editingCommentId = null;
    this.editingCommentText = '';
  }

  saveCommentEdit(comment: Comment): void {
    const id = comment.id;
    const draft = this.editingCommentText;
    if (!id || id !== this.editingCommentId || !draft.trim() || this.savingCommentId !== null) return;
    const session = this.editSession;
    this.savingCommentId = id;
    this.editError = '';
    this.postService.updateComment(id, draft.trim()).subscribe({
      next: updated => {
        this.savingCommentId = null;
        const idx = this.comments.findIndex(c => c.id === id);
        if (idx !== -1) this.comments[idx] = updated as Comment;
        if (session === this.editSession && draft === this.editingCommentText) this.cancelEdit();
      },
      error: error => {
        this.savingCommentId = null;
        if (session === this.editSession) this.editError = commentErrorMessage(error, 'Could not save your edit. Please try again.');
      }
    });
  }

  deleteComment(comment: Comment): void {
    if (!comment.id || !confirm('Delete this comment?')) return;
    this.postService.deleteComment(comment.id).subscribe({
      next: () => this.comments = this.comments.filter(c => c.id !== comment.id)
    });
  }

  isOwnComment(comment: Comment): boolean {
    const uid = Number(this.authService.getUid());
    return !!uid && uid === comment.author_id;
  }

  getReadingTime(): number {
    if (this.currentPost?.reading_minutes) {
      return this.currentPost.reading_minutes;
    }
    const text = stripTags(this.currentPost?.content || '');
    const words = text.trim().split(/\s+/).filter(w => w.length > 0).length;
    return Math.max(1, Math.ceil(words / 200));
  }
}
