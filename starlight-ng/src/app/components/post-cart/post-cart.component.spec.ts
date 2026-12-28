import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { PostService } from 'src/app/services/post.service';
import { Comment } from 'src/app/models/comment';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { MatDialogModule } from '@angular/material/dialog';

import { PostCartComponent } from './post-cart.component';
import { absoluteAppUrl } from 'src/app/utils/app-url';

describe('PostCartComponent', () => {
  let component: PostCartComponent;
  let fixture: ComponentFixture<PostCartComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule, HttpClientTestingModule, FormsModule, MatDialogModule],
      declarations: [ PostCartComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PostCartComponent);
    component = fixture.componentInstance;
  });

  describe('delayed comment writes', () => {
    it('does not request comments for an unsaved post', () => {
      const request = vi.spyOn(TestBed.inject(PostService), 'getPostComments').mockReturnValue(of([]));
      component.currentPost.id = undefined;
      component.getPostComments();
      expect(request).not.toHaveBeenCalled();
      expect(component.loadingComments).toBe(false);
    });

    it('tracks comments without an assigned ID separately', () => {
      const first = { body: 'First' } as Comment;
      const second = { body: 'Second' } as Comment;
      expect(component.commentKey(0, first)).not.toBe(component.commentKey(1, second));
      expect(component.commentKey(1, first)).toBe(component.commentKey(0, first));
    });

    beforeEach(() => {
      component.currentPost.id = 7;
      component.seeComments = true;
      vi.spyOn(component.authService, 'isLoggedIn').mockReturnValue(true);
    });

    it('keeps the edit draft and explains the comment length limit', () => {
      component.editComment({ id: 9, body: 'old' });
      Object.assign(TestBed.inject(PostService), {
        updateComment: () => throwError(() => ({ status: 400, error: { error: 'Comment is too long' } })),
      });
      component.editingCommentText = 'x'.repeat(1001);
      component.saveCommentEdit({ id: 9 });
      expect(component.editingCommentText).toHaveLength(1001);
      expect(component.editError).toContain('1,000');
    });

    it.each(['x'.repeat(1001), 'x'.repeat(996) + '&'])('keeps a rejected reply and explains the formatted limit (%#)', (draft) => {
      Object.assign(TestBed.inject(PostService), {
        commentPost: () => throwError(() => ({ status: 400, error: { error: 'Comment is too long' } })),
      });
      component.newComment.body = draft;
      component.submitComment();
      expect(component.newComment.body).toBe(draft);
      expect(component.replyError).toContain('&');
      expect(component.replyError).toContain('1,000');
    });

    it('posts once and keeps a newer reply when the response arrives', () => {
      const result = new Subject<Comment>();
      const post = vi.spyOn(TestBed.inject(PostService), 'commentPost').mockReturnValue(result);
      component.newComment.body = 'First';
      component.submitComment();
      component.submitComment();
      component.newComment.body = 'Next draft';
      result.next({ id: 12, body: 'First' });
      expect(component.newComment.body).toBe('Next draft');
      expect(post).toHaveBeenCalledTimes(1);
      expect(component.comments).toHaveLength(1);
    });

    it('does not close another editor or discard its draft', () => {
      const result = new Subject<Comment>();
      const save = vi.spyOn(TestBed.inject(PostService), 'updateComment').mockReturnValue(result);
      const first = { id: 12, body: 'Original' };
      const second = { id: 13, body: 'Second' };
      component.comments = [first, second];
      component.editComment(first);
      component.editingCommentText = 'Updated';
      component.saveCommentEdit(first);
      component.saveCommentEdit(first);
      component.editComment(second);
      component.editingCommentText = 'Unsent';
      result.next({ id: 12, body: 'Updated' });
      expect(component.editingCommentId).toBe(13);
      expect(component.editingCommentText).toBe('Unsent');
      expect(save).toHaveBeenCalledTimes(1);
      expect(component.comments[0].body).toBe('Updated');
    });

    it('keeps the draft on failed load and failed post, then posts once on retry', () => {
      const api = TestBed.inject(PostService);
      const loading = new Subject<Comment[]>();
      vi.spyOn(api, 'getPostComments').mockReturnValueOnce(throwError(() => new Error())).mockReturnValue(loading);
      const post = vi.spyOn(api, 'commentPost').mockReturnValueOnce(throwError(() => new Error()))
        .mockReturnValue(of({ id: 15, body: 'Draft' }));
      component.newComment.body = 'Draft';
      component.getPostComments();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Retry loading');
      component.getPostComments();
      component.submitComment();
      expect(post).not.toHaveBeenCalled();
      loading.next([]);
      component.submitComment();
      fixture.detectChanges();
      expect(component.newComment.body).toBe('Draft');
      expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('Could not post');
      component.submitComment();
      expect(component.newComment.body).toBe('');
      expect(component.replyError).toBe('');
      expect(component.displayCommentCount).toBe(1);
    });

    it('allows retry after an edit fails and closes only the submitted editor', () => {
      const comment = { id: 12, body: 'Original' };
      const api = TestBed.inject(PostService);
      vi.spyOn(api, 'updateComment').mockReturnValueOnce(throwError(() => new Error()))
        .mockReturnValue(of({ id: 12, body: 'Retry' }));
      component.comments = [comment];
      component.editComment(comment);
      component.editingCommentText = 'Retry';
      component.saveCommentEdit(comment);
      expect(component.editError).toContain('Could not save');
      expect(component.editingCommentText).toBe('Retry');
      component.saveCommentEdit(comment);
      expect(component.comments[0].body).toBe('Retry');
      expect(component.editError).toBe('');
      expect(component.editingCommentId).toBeNull();
    });

    it('keeps focus in a reopened editor even if it contains the submitted text', async () => {
      const result = new Subject<Comment>();
      vi.spyOn(TestBed.inject(PostService), 'updateComment').mockReturnValue(result);
      const comment = { id: 12, body: 'Original' };
      component.comments = [comment];
      component.editComment(comment);
      component.editingCommentText = 'Revised';
      component.saveCommentEdit(comment);
      component.cancelEdit();
      component.editComment(comment);
      component.editingCommentText = 'Revised';
      fixture.detectChanges();
      await fixture.whenStable();
      const editor = fixture.nativeElement.querySelector('.edit-comment-input');
      editor.focus();
      expect(fixture.nativeElement.querySelector('.edit-actions button').disabled).toBe(true);
      result.next({ id: 12, body: 'Revised' });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(editor);
      expect(fixture.nativeElement.querySelector('.edit-actions button').disabled).toBe(false);
    });

    it('keeps later typing in the same editor', () => {
      const result = new Subject<Comment>();
      vi.spyOn(TestBed.inject(PostService), 'updateComment').mockReturnValue(result);
      const comment = { id: 12, body: 'Original' };
      component.comments = [comment];
      component.editComment(comment);
      component.editingCommentText = 'Submitted';
      component.saveCommentEdit(comment);
      component.editingCommentText = 'Still editing';
      result.next({ id: 12, body: 'Submitted' });
      expect(component.editingCommentText).toBe('Still editing');
      expect(component.editingCommentId).toBe(12);
    });
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('shows decoded comment text while retaining the encoded edit value', async () => {
    const comment = {
      id: 12,
      body: 'Use &lt;strong&gt; &amp; examples.',
      display_body: 'Use <strong> & examples.',
    };
    component.seeComments = true;
    component.comments = [comment];
    fixture.detectChanges();
    await fixture.whenStable();
    const content = fixture.nativeElement.querySelector('.comment-post');
    expect(content).not.toBeNull();
    expect(content.textContent).toContain('Use <strong> & examples.');
    expect(content.querySelector('strong')).toBeNull();
    component.editComment(comment);
    expect(component.editingCommentText).toBe(comment.body);
  });

  describe('share feedback', () => {
    let clipboardDescriptor: PropertyDescriptor | undefined;
    let writeText: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      writeText = vi.fn();
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText }
      });
      component.currentPost.slug = 'sample-story';
      fixture.detectChanges();
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.clearAllTimers();
      vi.useRealTimers();
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    });

    it('shows success only after copying the correct link', async () => {
      let resolve!: () => void;
      writeText.mockReturnValue(new Promise<void>(done => { resolve = done; }));
      const sharing = component.sharePost();
      expect(writeText).toHaveBeenCalledWith(absoluteAppUrl('/post/sample-story'));
      expect(component.successMessage).toBe('');
      resolve();
      await sharing;
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.alert-success')?.textContent).toContain('Link copied!');
      vi.advanceTimersByTime(2000);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
    });

    it('shows a useful error instead of success when copying is denied', async () => {
      const denied = Promise.reject(new Error('Clipboard denied'));
      void denied.catch(() => {});
      writeText.mockReturnValue(denied);
      await component.sharePost();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
      expect(fixture.nativeElement.querySelector('[role=alert].alert-danger')?.textContent).toContain('Could not copy');
    });

    it('keeps feedback for the latest copy attempt when an older one settles late', async () => {
      let resolveFirst!: () => void;
      writeText.mockReturnValueOnce(new Promise<void>(done => { resolveFirst = done; }));
      const first = component.sharePost();
      const denied = Promise.reject(new Error('Clipboard denied'));
      void denied.catch(() => {});
      writeText.mockReturnValueOnce(denied);
      await component.sharePost();
      resolveFirst();
      await first;
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
      expect(fixture.nativeElement.querySelector('[role=alert].alert-danger')?.textContent).toContain('Could not copy');
    });

    it('handles an unavailable clipboard', async () => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      await component.sharePost();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.alert-success')).toBeNull();
      expect(fixture.nativeElement.querySelector('[role=alert].alert-danger')?.textContent).toContain('Could not copy');
    });
  });

  describe('story likes', () => {
    beforeEach(() => {
      component.currentPost.id = 7;
      Object.assign(component.authService, { isLoggedIn: () => true });
    });

    it('uses the saved state and count even if another tab already liked the story', () => {
      const http = TestBed.inject(HttpTestingController);
      component.toggleLike();
      http.expectOne(req => req.url.endsWith('/posts/7/like')).flush({ success: 'unliked', likes: 7 });
      expect(component.isLiked).toBe(false);
      expect(component.currentPost.likes).toBe(7);
      http.verify();
    });

    it('sends one request at a time and permits retry after failure', () => {
      const http = TestBed.inject(HttpTestingController);
      component.toggleLike();
      component.toggleLike();
      http.expectOne(req => req.url.endsWith('/posts/7/like')).flush({}, { status: 503, statusText: 'Offline' });
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Could not update');
      component.toggleLike();
      http.expectOne(req => req.url.endsWith('/posts/7/like')).flush({ success: 'liked', likes: 3 });
      fixture.detectChanges();
      expect(component.isLiked).toBe(true);
      expect(component.currentPost.likes).toBe(3);
      expect(fixture.nativeElement.textContent).not.toContain('Could not update');
      http.verify();
    });
  });
});
