import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, catchError, switchMap } from 'rxjs';
import { Post } from 'src/app/models/post';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { PostService } from 'src/app/services/post.service';
import { checkStoryTitle } from 'src/app/utils/story-title';
import { tinymceBaseUrl } from 'src/app/utils/app-url';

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
  selector: 'app-edit-post',
  standalone: false,
  templateUrl: './edit-post.component.html',
  styleUrls: ['./edit-post.component.css']
})
export class EditPostComponent implements OnInit {
  communityList: string[] = [];
  post: Post = new Post();
  postId: number = 0;
  errorMessage = '';
  isLoading = false;
  isSaving = false;
  /** The post could not be opened for editing, so the form stays hidden. */
  loadFailed = false;
  private visit = 0;
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  editorConfig = {
    base_url: tinymceBaseUrl(),
    suffix: '.min',
    license_key: 'gpl',
    plugins: 'lists link table code help wordcount',
    toolbar: 'undo redo | blocks | bold italic | alignleft aligncenter alignright | bullist numlist outdent indent | link | code | help',
    menubar: false,
    branding: false,
    height: 400,
    content_style: 'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 14px; }'
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private data: DataService,
    private postService: PostService,
    private authService: AuthService
  ) {
    this.communityList = this.data.communityList;
  }

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    // The component is reused when only :id changes, so every navigation starts from a
    // blank form, and switchMap drops a late reply for the post we just left.
    this.route.params.pipe(
      switchMap(params => {
        this.startLoading(+params['id']);
        if (!Number.isInteger(this.postId) || this.postId <= 0) {
          this.failLoad('Post not found or you do not have permission to edit it.');
          return EMPTY;
        }
        return this.postService.getPost(this.postId).pipe(
          catchError(() => {
            this.failLoad('Post not found or you do not have permission to edit it.');
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(data => { this.showPost(data); });
  }

  private startLoading(id: number): void {
    this.visit++;
    this.postId = id;
    this.post = new Post();
    this.errorMessage = '';
    this.loadFailed = false;
    this.isSaving = false;
    this.isLoading = true;
  }

  private failLoad(message: string): void {
    this.errorMessage = message;
    this.loadFailed = true;
    this.isLoading = false;
  }

  private showPost(data: Post): void {
    // GET /api/posts/:id returns any published post, so check ownership here instead
    // of letting someone edit a stranger's story and only fail when they press Save.
    const uid = Number(this.authService.getUid());
    if (!uid || data.author_id !== uid) {
      this.failLoad('You can only edit your own posts.');
      return;
    }
    this.post = data;
    this.isLoading = false;
  }

  cancelEdit(): void {
    this.router.navigate(['/explore']);
  }

  savePost(): void {
    if (this.isLoading || this.isSaving || this.loadFailed || !this.validateForm()) return;

    this.isSaving = true;
    this.errorMessage = '';

    const postData = {
      title: this.post.title?.trim() || '',
      content: this.post.content?.trim() || ''
    };

    // Let the PUT finish, even if the author leaves and reopens the same post.
    const visit = this.visit;
    this.postService.updatePost(this.postId, postData).subscribe({
      next: () => {
        if (this.destroyRef.destroyed || visit !== this.visit) return;
        this.isSaving = false;
        this.changeDetector.markForCheck();
        this.router.navigate(['/explore']);
      },
      error: (error) => {
        if (this.destroyRef.destroyed || visit !== this.visit) return;
        this.isSaving = false;
        this.changeDetector.markForCheck();
        if (error.status === 403) {
          this.errorMessage = 'You can only edit your own posts.';
        } else {
          this.errorMessage = 'Failed to update post. Please try again.';
        }
      }
    });
  }

  get titleCheck() {
    return checkStoryTitle(this.post.title);
  }

  private validateForm(): boolean {
    const { error } = this.titleCheck;
    if (error) {
      this.errorMessage = error;
      return false;
    }

    if (!this.post.content?.trim()) {
      this.errorMessage = 'Please enter content.';
      return false;
    }
    const textContent = stripTags(this.post.content).trim();
    if (!textContent) {
      this.errorMessage = 'Please enter actual content.';
      return false;
    }
    return true;
  }
}
