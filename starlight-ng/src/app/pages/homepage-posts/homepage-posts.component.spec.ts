import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { PostService } from 'src/app/services/post.service';
import { HomepagePostsComponent } from './homepage-posts.component';

describe('HomepagePostsComponent', () => {
  let component: HomepagePostsComponent;
  let fixture: ComponentFixture<HomepagePostsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule, FormsModule],
      declarations: [ HomepagePostsComponent ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HomepagePostsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('receives a confirmed removal after sorting has replaced the original card', () => {
    const http = TestBed.inject(HttpTestingController);
    const posts = [{ id: 1 }, { id: 2 }];
    http.expectOne(req => req.url.includes('posts?page=1')).flush({ posts, total: 2, has_more: false });
    TestBed.inject(PostService).deletePost(1).subscribe();
    const deletion = http.expectOne(req => req.url.endsWith('/delete-post/1'));
    component.sortOption = 'oldest';
    component.onSortChange();
    http.expectOne(req => req.url.includes('sort=oldest')).flush({
      posts: [...posts].reverse(), total: 2, has_more: false
    });
    expect(component.posts.length).toBe(2);
    deletion.flush('Post was deleted');
    expect(component.posts).toEqual([{ id: 2 }]);
    expect(component.total).toBe(1);
    http.verify();
  });

  it('updates the total only for a visible story and ignores duplicate confirmations', () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.includes('posts?page=1')).flush({
      posts: [{ id: 1 }, { id: 2 }], total: 2, has_more: false
    });
    component.onPostDeleted(1);
    component.onPostDeleted(1);
    component.onPostDeleted(99);
    expect(component.posts.map(p => p.id)).toEqual([2]);
    expect(component.total).toBe(1);
    http.verify();
  });

  it('recovers a shifted story when deletion races a pending page and a retry', () => {
    const http = TestBed.inject(HttpTestingController);
    const story = (id: number) => ({ id });
    const page = Array.from({ length: 12 }, (_, i) => story(i + 1));
    http.expectOne(req => req.url.includes('posts?page=1')).flush({
      posts: page, total: 14, has_more: true
    });
    component.loadMore();
    const stale = http.expectOne(req => req.url.includes('posts?page=2'));
    component.onPostDeleted(4);
    expect(stale.cancelled).toBe(true);
    http.expectOne(req => req.url.includes('posts?page=1')).flush(null, { status: 503, statusText: 'Busy' });
    expect(component.posts.length).toBe(11);
    component.loadMore();
    const shifted = [...page.filter(p => p.id !== 4), story(13)];
    http.expectOne(req => req.url.includes('posts?page=1')).flush({
      posts: shifted, total: 13, has_more: true
    });
    component.loadMore();
    http.expectOne(req => req.url.includes('posts?page=2')).flush({
      posts: [story(14)], total: 13, has_more: false
    });
    expect(component.posts).toEqual([...shifted, story(14)]);
    http.verify();
  });

  it('retries the same page without losing the first stories', () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.includes('posts?page=1')).flush({
      posts: [{ id: 1 }], total: 2, has_more: true
    });
    component.loadMore();
    http.expectOne(req => req.url.includes('posts?page=2')).flush(null, { status: 503, statusText: 'Busy' });
    expect(component.posts.map(p => p.id)).toEqual([1]);
    component.loadMore();
    http.expectOne(req => req.url.includes('posts?page=2')).flush({
      posts: [{ id: 2 }], total: 2, has_more: false
    });
    expect(component.posts.map(p => p.id)).toEqual([1, 2]);
    http.verify();
  });

  it('cancels a previous sort and distinguishes errors from an empty feed', () => {
    const http = TestBed.inject(HttpTestingController);
    const old = http.expectOne(req => req.url.includes('sort=newest'));
    component.sortOption = 'oldest';
    component.onSortChange();
    expect(old.cancelled).toBe(true);
    http.expectOne(req => req.url.includes('sort=oldest')).flush(null, { status: 503, statusText: 'Busy' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('No posts yet');
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    http.expectOne(req => req.url.includes('sort=oldest')).flush({ posts: [], total: 0, has_more: false });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No posts yet');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
