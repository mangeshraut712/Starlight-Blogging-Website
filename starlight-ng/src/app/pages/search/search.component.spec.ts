import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { BehaviorSubject, EMPTY, Observable, Subject, of, throwError } from 'rxjs';

import { SearchComponent } from './search.component';
import { PostService } from 'src/app/services/post.service';
import { DataService } from 'src/app/services/data.service';
import { MetaService } from 'src/app/services/meta.service';
import { Post } from 'src/app/models/post';

type SearchResponse = { results: Post[]; count: number };

describe('SearchComponent', () => {
  let params: BehaviorSubject<Record<string, string>>;
  let reply: () => Observable<SearchResponse>;
  let calls: [string, string | undefined][];
  let fixture: ComponentFixture<SearchComponent>;
  let component: SearchComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const found = (...titles: string[]): SearchResponse => ({
    results: titles.map((title, i) => ({ id: i + 1, title }) as unknown as Post),
    count: titles.length,
  });

  beforeEach(async () => {
    params = new BehaviorSubject<Record<string, string>>({});
    calls = [];
    reply = () => of(found());

    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, FormsModule],
      declarations: [SearchComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: params } },
        {
          provide: PostService,
          useValue: {
            deletedPost$: EMPTY,
            searchPosts: (q: string, label?: string) => {
              calls.push([q, label]);
              return reply();
            },
          },
        },
        { provide: DataService, useValue: { communityList: ['News'] } },
        { provide: MetaService, useValue: { setPageMeta: () => {}, resetMeta: () => {} } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SearchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not search until there is a query or a community', () => {
    expect(calls).toEqual([]);
    expect(component.hasSearched).toBe(false);
  });

  it('does not search or show an error for whitespace-only URL filters', () => {
    reply = () => throwError(() => ({ status: 400 }));
    params.next({ q: '  ', label: ' \t ' });
    fixture.detectChanges();
    expect(calls).toEqual([]);
    expect(component.query).toBe('');
    expect(component.labelFilter).toBe('');
    expect(component.hasSearched).toBe(false);
    expect(text()).not.toContain("That search couldn't be run");
  });

  it('normalizes nonempty URL filters before searching and displaying them', () => {
    reply = () => of(found('Moon'));
    params.next({ q: '  space ', label: ' News  ' });
    fixture.detectChanges();
    expect(calls).toEqual([['space', 'News']]);
    expect(component.query).toBe('space');
    expect(component.labelFilter).toBe('News');
    expect(text()).toContain('for "space"');
  });

  it('dismisses a previous failed search when URL filters become blank', () => {
    reply = () => throwError(() => ({ status: 503 }));
    params.next({ q: 'moon' });
    fixture.detectChanges();
    expect(component.canRetry).toBe(true);

    params.next({ q: '  ', label: '  ' });
    fixture.detectChanges();
    component.retrySearch();
    expect(calls).toEqual([['moon', '']]);
    expect(component.hasSearched).toBe(false);
    expect(component.searchFailed).toBe(false);
    expect(component.searchErrorMessage).toBe('');
    expect(component.canRetry).toBe(false);
    expect(text()).not.toContain("couldn't reach the server");
  });

  it('runs the search from the URL and shows the count', () => {
    reply = () => of(found('Moon', 'Mars'));
    params.next({ q: ' space ', label: 'News' });
    fixture.detectChanges();
    expect(calls).toEqual([['space', 'News']]);
    expect(component.resultCount).toBe(2);
    expect(text()).toContain('Found 2 results');
  });

  it('keeps the results labeled with the submitted filters while the form is edited', () => {
    const pending = new Subject<SearchResponse>();
    reply = () => pending;
    params.next({ q: ' moon ', label: ' News ' });
    component.query = 'mars';
    component.labelFilter = '';
    const moon = found('Moon');
    pending.next(moon);
    fixture.detectChanges();

    expect(component.resultCount).toBe(1);
    expect(component.results).toEqual(moon.results);
    const count = () => fixture.nativeElement.querySelector('.results-count').textContent;
    expect(count()).toContain('for "moon"');
    expect(count()).toContain('in News');
    expect(component.query).toBe('mars');
    expect(calls).toEqual([['moon', 'News']]);

    reply = () => of(found());
    params.next({ q: 'mars' });
    pending.next(found('Late Moon'));
    fixture.detectChanges();
    expect(calls).toEqual([['moon', 'News'], ['mars', '']]);
    expect(component.resultCount).toBe(0);
    expect(component.results).toEqual([]);
    expect(text()).toContain('No posts found');
    expect(count()).toContain('for "mars"');
    expect(count()).not.toContain('in News');
  });

  it('keeps community-only results free of unsubmitted search terms', () => {
    reply = () => of(found('Community story'));
    params.next({ label: 'News' });
    component.query = 'draft';
    component.labelFilter = 'Other';
    fixture.detectChanges();

    const caption = fixture.nativeElement.querySelector('.results-count').textContent;
    expect(caption).toContain('in News');
    expect(caption).not.toContain('draft');
    expect(caption).not.toContain('Other');
    expect(calls).toEqual([['', 'News']]);
    expect(component.resultCount).toBe(1);
  });

  it('removes the old search term from page metadata when the URL is cleared', () => {
    const setPageMeta = vi.spyOn(TestBed.inject(MetaService), 'setPageMeta');
    params.next({ q: 'moon' });
    expect(setPageMeta).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Search: moon' }));
    params.next({});
    expect(setPageMeta).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Search' }));
    expect(calls).toEqual([['moon', '']]);
  });

  it('says so when nothing matches', () => {
    params.next({ q: 'nothing' });
    fixture.detectChanges();
    expect(component.searchFailed).toBe(false);
    expect(text()).toContain('No posts found');
  });

  it('reports a failed request instead of claiming there are no posts, and retries', () => {
    reply = () => throwError(() => ({ status: 503 }));
    params.next({ q: 'moon' });
    fixture.detectChanges();
    expect(component.searchFailed).toBe(true);
    expect(component.isLoading).toBe(false);
    expect(text()).toContain("couldn't reach the server");
    expect(text()).not.toContain('No posts found');
    expect(text()).not.toContain('Found 0 results');

    reply = () => of(found('Moon'));
    const retry = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
      b => b.textContent?.includes('Try again')
    );
    retry?.click();
    fixture.detectChanges();
    expect(calls).toEqual([['moon', ''], ['moon', '']]);
    expect(component.searchFailed).toBe(false);
    expect(text()).toContain('Found 1 result');
    expect(text()).not.toContain("couldn't reach the server");
  });

  it('clears an earlier failure when the query is removed', () => {
    reply = () => throwError(() => new Error('down'));
    params.next({ q: 'moon' });
    fixture.detectChanges();
    params.next({});
    fixture.detectChanges();
    expect(component.searchFailed).toBe(false);
    expect(component.hasSearched).toBe(false);
    expect(text()).not.toContain("couldn't reach the server");
  });

  it('search() trims the query into the URL and skips empty searches', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.query = '   ';
    component.search();
    expect(navigate).not.toHaveBeenCalled();

    component.query = '  moon ';
    component.search();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({
      queryParams: { q: 'moon', label: null },
      replaceUrl: true,
    }));
  });

  it('retries the search in the URL, not edited form input', () => {
    reply = () => throwError(() => ({ status: 503 }));
    params.next({ q: 'moon' });
    fixture.detectChanges();
    component.query = 'edited';
    reply = () => of(found('Moon'));
    component.retrySearch();
    fixture.detectChanges();
    expect(calls).toEqual([['moon', ''], ['moon', '']]);
    expect(component.query).toBe('moon');
  });

  it('lets a newer search cancel a pending retry', () => {
    reply = () => throwError(() => ({ status: 503 }));
    params.next({ q: 'moon' });
    fixture.detectChanges();

    const pending = new Subject<SearchResponse>();
    reply = () => pending;
    component.retrySearch();
    reply = () => of(found('Mars'));
    params.next({ q: 'mars' });
    pending.next(found('Late moon'));
    pending.error({ status: 503 });
    fixture.detectChanges();
    expect(component.results.map(r => r.title)).toEqual(['Mars']);
    expect(component.searchFailed).toBe(false);
  });

  it('does not offer a retry for a rejected query and explains rate limiting', () => {
    reply = () => throwError(() => ({ status: 400 }));
    params.next({ q: 'x'.repeat(10) });
    fixture.detectChanges();
    expect(text()).toContain("That search couldn't be run. Check your search terms and filters.");
    expect(component.canRetry).toBe(false);
    component.retrySearch();
    expect(calls.length).toBe(1);

    reply = () => throwError(() => ({ status: 429 }));
    params.next({ q: 'again' });
    fixture.detectChanges();
    expect(text()).toContain('Too many searches');
    expect(component.canRetry).toBe(true);
  });

  it('returns focus to the query when clearing a search removes the Clear button', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    params.next({ q: 'first', label: 'News' });
    fixture.detectChanges();
    await fixture.whenStable();

    const clear = fixture.debugElement.query(By.css('.btn-clear'));
    if (!clear) throw new Error('Expected a clear button for an active query');
    clear.nativeElement.focus();
    clear.nativeElement.click();
    expect(navigate).toHaveBeenCalledWith(['/search']);
    params.next({});
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.debugElement.query(By.css('.btn-clear'))).toBeNull();
    const query = fixture.debugElement.query(By.css('#search-query'));
    if (!query) throw new Error('Expected the search box to remain mounted');
    expect(query.nativeElement.value).toBe('');
    expect(document.activeElement).toBe(query.nativeElement);
  });

  it('limits the query box to the API maximum', () => {
    const input = (fixture.nativeElement as HTMLElement).querySelector('#search-query');
    expect(input?.getAttribute('maxlength')).toBe('200');
  });
});
