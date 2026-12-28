import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, EMPTY, Observable, Subject, of, throwError } from 'rxjs';

import { CommunityLabelComponent } from './community-label.component';
import { PostService } from 'src/app/services/post.service';
import { Post } from 'src/app/models/post';

const posts = (...ids: number[]) => ids.map(id => ({ id, title: 'Post ' + id }) as Post);

describe('CommunityLabelComponent loading states', () => {
  let params: BehaviorSubject<{ label: string }>;
  let byLabel: Map<string, () => Observable<Post[]>>;
  let calls: string[];
  let fixture: ComponentFixture<CommunityLabelComponent>;
  let component: CommunityLabelComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const retryButton = () => (fixture.nativeElement as HTMLElement).querySelector('button');

  beforeEach(async () => {
    params = new BehaviorSubject({ label: 'News' });
    calls = [];
    byLabel = new Map<string, () => Observable<Post[]>>([['News', () => of(posts(1, 2))], ['Art', () => of([])]]);

    await TestBed.configureTestingModule({
      declarations: [CommunityLabelComponent],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
      providers: [
        { provide: ActivatedRoute, useValue: { params } },
        {
          provide: PostService,
          useValue: {
            deletedPost$: EMPTY,
            getPostsByLabel: (label: string) => {
              calls.push(label);
              return byLabel.get(label)?.() ?? throwError(() => ({ status: 503 }));
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CommunityLabelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('lists the community posts', () => {
    expect(component.label).toBe('News');
    expect(component.posts.map(p => p.id)).toEqual([1, 2]);
    expect(fixture.nativeElement.querySelectorAll('app-post-cart').length).toBe(2);
  });

  it('says the community is empty only when the request succeeded', () => {
    params.next({ label: 'Art' });
    fixture.detectChanges();
    expect(text()).toContain('No posts in this community yet');
    expect(text()).not.toContain("couldn't load");
  });

  it('reports a failed load instead of an empty community, and retries it', () => {
    params.next({ label: 'Travel' });
    fixture.detectChanges();
    expect(component.loadFailed).toBe(true);
    expect(component.posts).toEqual([]);
    expect(text()).toContain("We couldn't load the posts in this community.");
    expect(text()).not.toContain('No posts in this community yet');

    byLabel.set('Travel', () => of(posts(7)));
    retryButton()?.click();
    fixture.detectChanges();
    expect(calls).toEqual(['News', 'Travel', 'Travel']);
    expect(component.loadFailed).toBe(false);
    expect(component.posts.map(p => p.id)).toEqual([7]);
  });

  it('never shows a previous community’s posts or a late reply for it', () => {
    const slow = new Subject<Post[]>();
    byLabel.set('Slow', () => slow);
    params.next({ label: 'Slow' });
    fixture.detectChanges();
    expect(component.posts).toEqual([]);
    expect(component.isLoading).toBe(true);

    params.next({ label: 'Art' });
    slow.next(posts(99));
    fixture.detectChanges();
    expect(component.label).toBe('Art');
    expect(component.posts).toEqual([]);
    expect(text()).toContain('No posts in this community yet');
  });
});
