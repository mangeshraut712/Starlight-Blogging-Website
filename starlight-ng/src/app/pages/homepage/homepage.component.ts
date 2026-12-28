import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { AuthService } from 'src/app/services/auth.service';
import { collection, Story } from './collection';

const savedKey = 'starlight.short-fiction.saved';

function legacyList(raw: string | null): unknown[] {
  try {
    const ids: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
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
  private readonly unsavedChanges = new Map<string, boolean>();
  savedOnly = false;
  sessionOnly = false;
  largePrint = false;
  @ViewChild('collectionShelf') private collectionShelf?: ElementRef<HTMLElement>;
  private readerOpener: Element | null = null;

  constructor(
    private readonly changeDetector: ChangeDetectorRef,
    private router: Router,
    private postService: PostService,
    public authService: AuthService
  ) {}

  ngOnInit(): void {
    this.refreshSaved();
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

  nextInReader(reader: HTMLDialogElement, title: HTMLElement): void {
    this.changeStory(1);
    // Render the new title before assistive technology receives focus.
    this.changeDetector.detectChanges();
    reader.scrollTop = 0;
    title.focus({ preventScroll: true });
  }

  read(item: Story, reader: HTMLDialogElement): void {
    this.featured = this.stories.indexOf(item);
    this.readerOpener = reader.ownerDocument.activeElement;
    // showModal moves focus immediately and exposes the dialog's accessible name.
    this.changeDetector.detectChanges();
    reader.showModal();
    reader.scrollTop = 0;
  }

  onReaderClose(reader: HTMLDialogElement, savedFilter: HTMLButtonElement): void {
    if (reader.open) return;
    const opener = this.readerOpener;
    this.readerOpener = null;
    const doc = reader.ownerDocument;
    // Native focus restoration cannot return to a book removed from Saved.
    if (opener && !opener.isConnected && (doc.activeElement === doc.body || reader.contains(doc.activeElement))) {
      savedFilter.focus();
    }
  }

  @HostListener('window:storage', ['$event'])
  onStorage(event: StorageEvent): void {
    if (event.key === null || event.key === savedKey || event.key.startsWith(`${savedKey}.`)) {
      this.refreshSaved();
      this.keepShelfFocus();
    }
  }

  private refreshSaved(): void {
    try {
      // Existing reading lists stay valid until a story has its own preference.
      const legacy = legacyList(localStorage.getItem(savedKey));
      const saved = new Set<string>();
      for (const { id } of this.stories) {
        const value = localStorage.getItem(`${savedKey}.${id}`);
        const stored = value === null ? legacy.includes(id) : value === 'true';
        if (this.unsavedChanges.get(id) ?? stored) saved.add(id);
      }
      this.saved = saved;
      this.sessionOnly = this.unsavedChanges.size > 0;
    } catch {
      this.sessionOnly = true;
    }
  }

  toggleSave(item: Story): void {
    const saving = !this.saved.has(item.id);
    if (saving) this.saved.add(item.id);
    else this.saved.delete(item.id);
    try {
      // A write in another tab can no longer overwrite a different story.
      localStorage.setItem(`${savedKey}.${item.id}`, String(saving));
      this.unsavedChanges.delete(item.id);
      this.refreshSaved();
    } catch {
      this.unsavedChanges.set(item.id, saving);
      this.sessionOnly = true;
    }
    this.keepShelfFocus();
  }

  private keepShelfFocus(): void {
    const shelf = this.collectionShelf?.nativeElement;
    if (!this.savedOnly || !shelf) return;
    const doc = shelf.ownerDocument;
    const focused = doc.activeElement;
    const row = focused?.closest('article');
    if (!focused || !row || !shelf.contains(row)) return;

    // The old row still has focus until Angular renders the updated saved list.
    const index = Array.from(shelf.querySelectorAll('article')).indexOf(row);
    this.changeDetector.detectChanges();
    if (focused.isConnected || doc.activeElement !== doc.body) return;

    // Land on a title rather than another Remove button when a key repeats.
    const books = shelf.querySelectorAll<HTMLButtonElement>('.book');
    const target = books[Math.min(index, books.length - 1)] ?? shelf.querySelector<HTMLButtonElement>('.empty button');
    target?.focus();
  }

  startWriting(): void {
    this.router.navigate([this.authService.isLoggedIn() ? '/new-post' : '/registration']);
  }

  hasPlatformActivity(): boolean {
    return this.stats.writers > 0 || this.stats.posts > 0 || this.stats.comments > 0;
  }
}
