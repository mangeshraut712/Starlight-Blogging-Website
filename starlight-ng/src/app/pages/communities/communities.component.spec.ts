import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';

import { Subject } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { DataService } from 'src/app/services/data.service';
import { CommunitiesComponent } from './communities.component';

describe('CommunitiesComponent', () => {
  let component: CommunitiesComponent;
  let fixture: ComponentFixture<CommunitiesComponent>;

  let requests: Subject<Post[]>[];

  beforeEach(async () => {
    requests = [];
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, FormsModule],
      providers: [
        { provide: DataService, useValue: { communityList: ['Books', 'Art'] } },
        { provide: PostService, useValue: { getAllPosts: () => {
          const request = new Subject<Post[]>();
          requests.push(request);
          return request;
        } } }
      ],
      declarations: [ CommunitiesComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CommunitiesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('keeps topic links without inventing empty communities on failure', () => {
    component.filterOption = 'with_posts';
    requests[0].error(new Error('Offline'));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('a[href^="/community/"]')).toHaveLength(2);
    expect(root.textContent).not.toContain('0 posts');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('unavailable');
    expect(root.querySelector<HTMLSelectElement>('#filterSelect')?.disabled).toBe(true);
  });

  it('offers a working retry after malformed success responses', () => {
    const root: HTMLElement = fixture.nativeElement;
    for (const invalid of [{}, [null], [{ label: 'Art', created_at: 'invalid' }]]) {
      requests[requests.length - 1].next(invalid as unknown as Post[]);
      fixture.detectChanges();
      expect(component.isLoading).toBe(false);
      expect(root.querySelectorAll('a[href^="/community/"]')).toHaveLength(2);
      const retry = root.querySelector<HTMLButtonElement>('.alert button');
      if (!retry) throw new Error('Missing retry');
      retry.click();
      fixture.detectChanges();
      expect(retry.disabled).toBe(true);
    }
    requests[3].next([]);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(component.isLoading).toBe(false);
  });

  it('retries once per attempt and restores real counts and filters', async () => {
    const root: HTMLElement = fixture.nativeElement;
    for (let i = 0; i < 2; i++) {
      const pending = requests.at(-1);
      if (!pending) throw new Error('Expected a pending request');
      pending.error(new Error('Offline'));
      fixture.detectChanges();
      const retry = root.querySelector('button');
      if (!retry) throw new Error('Expected a retry button');
      retry.click();
      retry.click();
      fixture.detectChanges();
      expect(requests).toHaveLength(i + 2);
    }
    requests[2].next([{ label: 'Art', created_at: '2026-12-24' } as Post]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.querySelector<HTMLSelectElement>('#filterSelect')?.disabled).toBe(false);
    expect(root.querySelectorAll('.badge')).toHaveLength(2);
    component.filterOption = 'without_posts';
    fixture.detectChanges();
    expect(root.querySelector('.card')?.textContent).toContain('Books');
    expect(root.querySelectorAll('.card')).toHaveLength(1);
  });
});
