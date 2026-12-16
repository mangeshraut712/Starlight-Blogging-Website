import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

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
