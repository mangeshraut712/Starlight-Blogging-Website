import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { AuthService } from 'src/app/services/auth.service';
import { collection, Story } from './collection';

const savedKey = 'starlight.short-fiction.saved';

@Component({
  selector: 'app-homepage',
  standalone: false,
  templateUrl: './homepage.component.html',
  styleUrls: ['./homepage.component.css']
})
export class HomepageComponent implements OnInit {
  trendingPosts: Post[] = [];
  stats = { writers: 0, posts: 0, communities: 0, comments: 0 };
  feedStatus: 'loading' | 'ready' | 'error' = 'loading';
  readonly stories = collection;
  featured = 0;
  saved = new Set<string>();
  savedOnly = false;
  sessionOnly = false;
  largePrint = false;

  constructor(
    private readonly changeDetector: ChangeDetectorRef,
    private router: Router,
    private postService: PostService,
    public authService: AuthService
  ) {}

  ngOnInit(): void {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(savedKey) ?? '[]');
      if (Array.isArray(ids)) {
        this.saved = new Set(collection.filter(story => ids.includes(story.id)).map(story => story.id));
      }
    } catch {
      this.sessionOnly = true;
    }
    this.loadFeed();
    this.postService.getPlatformStats().subscribe({
      next: (stats) => { this.stats = stats; this.changeDetector.markForCheck(); },
      error: () => {}
    });
  }

  loadFeed(): void {
    this.feedStatus = 'loading';
    this.postService.getTrending(6).subscribe({
      next: (posts) => {
        this.trendingPosts = posts;
        this.feedStatus = 'ready';
        this.changeDetector.markForCheck();
      },
      error: () => { this.feedStatus = 'error'; this.changeDetector.markForCheck(); }
    });
  }

  get story(): Story {
    return this.stories.at(this.featured) ?? this.stories[0];
  }

  get shelf(): Story[] {
    return this.savedOnly ? this.stories.filter(item => this.saved.has(item.id)) : this.stories;
  }

  changeStory(delta: number): void {
    this.featured = (this.featured + delta + this.stories.length) % this.stories.length;
  }

  read(item: Story, reader: HTMLDialogElement): void {
    this.featured = this.stories.indexOf(item);
    reader.showModal();
    reader.scrollTop = 0;
  }

  toggleSave(item: Story): void {
    if (this.saved.has(item.id)) this.saved.delete(item.id);
    else this.saved.add(item.id);
    try {
      localStorage.setItem(savedKey, JSON.stringify([...this.saved]));
      this.sessionOnly = false;
    } catch {
      this.sessionOnly = true;
    }
  }

  startWriting(): void {
    this.router.navigate([this.authService.isLoggedIn() ? '/new-post' : '/registration']);
  }

  hasPlatformActivity(): boolean {
    return this.stats.writers > 0 || this.stats.posts > 0 || this.stats.comments > 0;
  }
}
