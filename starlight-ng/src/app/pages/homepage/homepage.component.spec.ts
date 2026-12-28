import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HomepageComponent } from './homepage.component';

describe('HomepageComponent', () => {
  let component: HomepageComponent;
  let fixture: ComponentFixture<HomepageComponent>;
  const savedKey = 'starlight.short-fiction.saved';

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule],
      declarations: [HomepageComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(HomepageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(savedKey);
    for (const story of component.stories) localStorage.removeItem(`${savedKey}.${story.id}`);
  });

  it('keeps keyboard removals on the next book, then the previous book, then Browse', () => {
    for (const item of component.stories) component.toggleSave(item);
    component.savedOnly = true;
    fixture.detectChanges();
    const books: NodeListOf<HTMLButtonElement> = fixture.nativeElement.querySelectorAll('.shelf .book');
    const remove: NodeListOf<HTMLButtonElement> = fixture.nativeElement.querySelectorAll('.shelf .icon-save');
    const removeAndRender = (button: HTMLButtonElement) => {
      button.focus();
      button.click();
      fixture.detectChanges();
    };

    removeAndRender(remove[1]);
    expect(document.activeElement).toBe(books[2]);
    removeAndRender(remove[2]);
    expect(document.activeElement).toBe(books[0]);
    removeAndRender(remove[0]);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.shelf .empty button'));
  });

  it('only repairs focus if a storage change removes the focused book', () => {
    const [first, second] = component.stories;
    component.toggleSave(first);
    component.toggleSave(second);
    component.savedOnly = true;
    fixture.detectChanges();
    const book = fixture.nativeElement.querySelector('.shelf .book');
    book.focus();
    for (const item of [second, first]) {
      const key = `${savedKey}.${item.id}`;
      localStorage.setItem(key, 'false');
      window.dispatchEvent(new StorageEvent('storage', { key }));
      fixture.detectChanges();
      expect(document.activeElement).toBe(item === second ? book : fixture.nativeElement.querySelector('.shelf .empty button'));
    }
  });

  it('renders the selected book before the dialog takes focus', () => {
    const reader: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    let titleAtOpen = '';
    reader.showModal = () => { titleAtOpen = reader.querySelector('h2')?.textContent ?? ''; };
    fixture.nativeElement.querySelectorAll('.book')[1].click();
    expect(titleAtOpen).toBe(component.stories[1].title);
  });

  for (const moved of [false, true]) {
    it(moved ? 'preserves focus moved before close' : 'returns to Saved when the opener disappears', () => {
      component.toggleSave(component.stories[1]);
      component.savedOnly = true;
      fixture.detectChanges();
      const reader: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
      const book: HTMLButtonElement = fixture.nativeElement.querySelector('.book');
      const saved = fixture.nativeElement.querySelector('.filters button:last-child');
      reader.showModal = () => { reader.open = true; };
      book.focus();
      book.click();
      const save = reader.querySelectorAll('button')[2];
      save.focus();
      save.click();
      fixture.detectChanges();
      expect(book.isConnected).toBe(false);
      reader.open = false;
      const browse: HTMLButtonElement = fixture.nativeElement.querySelector('.empty button');
      if (moved) browse.focus();
      reader.dispatchEvent(new Event('close'));
      expect(document.activeElement).toBe(moved ? browse : saved);
    });
  }

  it('focuses the updated title when advancing inside the reader', () => {
    const reader: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    reader.open = true;
    reader.scrollTop = 200;
    const title = reader.querySelector('h2');
    const next = reader.querySelector<HTMLButtonElement>('article button');
    if (!title || !next) throw new Error('Expected a reader title and next story button');
    let announcedTitle = '';
    title.addEventListener('focus', () => announcedTitle = title.textContent);
    next.focus();
    next.click();
    fixture.detectChanges();

    expect(document.activeElement).toBe(title);
    expect(announcedTitle).toBe(component.stories[1].title);
    expect(reader.scrollTop).toBe(0);
  });

  it('wraps in both directions and filters the local collection after a reload', () => {
    component.changeStory(-1);
    expect(component.story.id).toBe('letter');
    component.toggleSave(component.story);
    component.changeStory(1);
    expect(component.story.id).toBe('beacon');
    const second = TestBed.createComponent(HomepageComponent);
    second.detectChanges();
    second.componentInstance.savedOnly = true;
    expect(second.componentInstance.shelf.map(item => item.id)).toEqual(['letter']);
    second.componentInstance.toggleSave(component.stories[2]);
    expect(second.componentInstance.shelf).toHaveLength(0);
  });

  it('keeps independent saves and removals from two stale tabs', () => {
    const other = TestBed.createComponent(HomepageComponent);
    other.detectChanges();
    const [first, second, third] = component.stories;
    component.toggleSave(first);
    other.componentInstance.toggleSave(second);
    component.toggleSave(third);
    other.componentInstance.toggleSave(first);
    const reloaded = TestBed.createComponent(HomepageComponent);
    reloaded.detectChanges();
    expect([...reloaded.componentInstance.saved]).toEqual([second.id, third.id]);
  });

  it('syncs existing lists, per-story updates and storage clears from another tab', () => {
    const [first, second] = component.stories;
    localStorage.setItem(savedKey, JSON.stringify([first.id, 'unknown']));
    window.dispatchEvent(new StorageEvent('storage', { key: savedKey }));
    expect([...component.saved]).toEqual([first.id]);
    component.toggleSave(first);
    const key = `${savedKey}.${second.id}`;
    localStorage.setItem(key, 'true');
    window.dispatchEvent(new StorageEvent('storage', { key }));
    expect([...component.saved]).toEqual([second.id]);
    localStorage.removeItem(savedKey);
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(component.saved.size).toBe(0);
  });

  it('preserves new saves when the previous list is malformed', () => {
    localStorage.setItem(savedKey, '{');
    component.toggleSave(component.story);
    const other = TestBed.createComponent(HomepageComponent);
    other.detectChanges();
    expect([...other.componentInstance.saved]).toEqual([component.story.id]);
    expect(other.componentInstance.sessionOnly).toBe(false);
  });

  it('uses portrait crops sized for the current collection layout', () => {
    const image = fixture.nativeElement.querySelector('.book img');
    const style = getComputedStyle(image);
    const compact = window.matchMedia('(max-width: 1040px)').matches;
    const narrow = window.matchMedia('(max-width: 360px)').matches;
    const singleColumn = window.matchMedia('(max-width: 850px)').matches;
    expect(style.height).toBe(compact ? '84px' : '96px');
    expect(style.width).toBe(narrow || (compact && !singleColumn) ? '60px' : '80px');
    expect(style.objectFit).toBe('cover');
  });

  it('retains the selection when storage writes fail', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    component.toggleSave(component.story);
    expect(component.sessionOnly).toBe(true);
    expect(component.saved.has(component.story.id)).toBe(true);
  });

  it('retries the community feed independently of the built-in collection', () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.includes('trending')).flush(null, {status:503, statusText:'Busy'});
    http.expectOne(req => req.url.includes('stats')).flush(null, {status:503, statusText:'Busy'});
    fixture.detectChanges();
    expect(component.feedStatus).toBe('error');
    expect(fixture.nativeElement.querySelectorAll('.book')).toHaveLength(3);
    fixture.nativeElement.querySelector('.community button').click();
    http.expectOne(req => req.url.includes('trending')).flush([{slug:'published', title:'Published article'}]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/post/published"]').textContent).toContain('Published article');
    http.verify();
  });
});
