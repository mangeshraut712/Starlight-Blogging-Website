import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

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

  it('runs the search from the URL and shows the count', () => {
    reply = () => of(found('Moon', 'Mars'));
    params.next({ q: ' space ', label: 'News' });
    fixture.detectChanges();
    expect(calls).toEqual([['space', 'News']]);
    expect(component.resultCount).toBe(2);
    expect(text()).toContain('Found 2 results');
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
    expect(text()).toContain('Search is unavailable right now');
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
    expect(text()).not.toContain('Search is unavailable');
  });

  it('clears an earlier failure when the query is removed', () => {
    reply = () => throwError(() => new Error('down'));
    params.next({ q: 'moon' });
    fixture.detectChanges();
    params.next({});
    fixture.detectChanges();
    expect(component.searchFailed).toBe(false);
    expect(component.hasSearched).toBe(false);
    expect(text()).not.toContain('Search is unavailable');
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
});
