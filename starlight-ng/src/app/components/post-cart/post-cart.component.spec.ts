import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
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
});
