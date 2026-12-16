import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { AuthService } from 'src/app/services/auth.service';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-bookmarks',
  standalone: false,
  templateUrl: './bookmarks.component.html',
  styleUrls: ['./bookmarks.component.css']
})
export class BookmarksComponent implements OnInit {
  posts: Post[] = [];
  isLoading = false;
  loadFailed = false;

  constructor(
    private postService: PostService,
    private authService: AuthService,
    private router: Router,
    private changeDetector: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    this.loadBookmarks();
  }

  loadBookmarks(): void {
    if (this.isLoading) return;
    this.isLoading = true;
    this.loadFailed = false;
    this.postService.getBookmarks().pipe(
      finalize(() => {
        this.isLoading = false;
        this.changeDetector.markForCheck();
      })
    ).subscribe({
      next: (posts) => { this.posts = posts; },
      error: () => { this.loadFailed = true; }
    });
  }
}
