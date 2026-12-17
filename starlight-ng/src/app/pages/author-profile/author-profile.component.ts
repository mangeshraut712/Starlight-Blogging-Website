import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { User } from 'src/app/models/user';
import { Post } from 'src/app/models/post';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { MetaService } from 'src/app/services/meta.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-author-profile',
  standalone: false,
  templateUrl: './author-profile.component.html',
  styleUrls: ['./author-profile.component.css']
})
export class AuthorProfileComponent implements OnInit, OnDestroy {
  author?: User;
  posts: Post[] = [];
  username = '';
  isLoading = true;
  isFollowing = false;
  notFound = false;
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private route: ActivatedRoute,
    private userService: UserService,
    private authService: AuthService,
    private metaService: MetaService
  ) {}

  ngOnInit(): void {
    // switchMap drops the previous author's responses when the route changes, so a
    // slow reply for one author can never overwrite the page of the next.
    this.route.params.pipe(
      switchMap(params => {
        this.username = params['username'];
        this.startLoading();
        return this.userService.getAuthor(this.username).pipe(
          switchMap(author => {
            this.showAuthor(author);
            return this.userService.getAuthorPosts(this.username).pipe(
              map(res => res.posts),
              catchError(() => of([] as Post[]))
            );
          }),
          catchError(() => {
            this.notFound = true;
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

  ngOnDestroy(): void {
    this.metaService.resetMeta();
  }

  get canFollow(): boolean {
    const uid = Number(this.authService.getUid());
    return this.authService.isLoggedIn() && !!this.author?.id && this.author.id !== uid;
  }

  private startLoading(): void {
    // Clear the previous author so their profile never shows under another username.
    this.isLoading = true;
    this.notFound = false;
    this.author = undefined;
    this.posts = [];
    this.isFollowing = false;
  }

  private showAuthor(author: User): void {
    this.author = author;
    this.isFollowing = !!author.is_following;
    this.metaService.setPageMeta({
      title: `${author.first} ${author.last}`,
      description: author.bio || `Stories by ${author.first} ${author.last} on StarLight`
    });
  }

  toggleFollow(): void {
    if (!this.canFollow || !this.author?.id) return;
    this.userService.followUser(this.author.id, !this.isFollowing).subscribe({
      next: () => this.isFollowing = !this.isFollowing
    });
  }
}
