import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { Post } from 'src/app/models/post';
import { PostService } from 'src/app/services/post.service';
import { EditorComponent, EditorModule } from '@tinymce/tinymce-angular';

import { NewPostComponent } from './new-post.component';

describe('NewPostComponent', () => {
  let component: NewPostComponent;
  let fixture: ComponentFixture<NewPostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule, FormsModule, EditorModule],
      declarations: [ NewPostComponent ]
    })
    .compileComponents();

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(NewPostComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('checks trimmed title code points before publishing without changing the draft', () => {
    const add = vi.spyOn(TestBed.inject(PostService), 'addPost').mockReturnValue(new Subject<Post>());
    const title = '🌙'.repeat(200);
    component.newPost = { title: title + '!', label: component.communityList[0], content: 'Body' };
    component.createNewPost();
    expect(add).not.toHaveBeenCalled();
    expect(component.newPost.title).toBe(title + '!');
    component.newPost.title = '  ' + title + '  ';
    component.createNewPost();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ title }));
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/login']);
  });

  function publish() {
    const result = new Subject<Post>();
    const add = vi.spyOn(TestBed.inject(PostService), 'addPost').mockReturnValue(result);
    const navigate = vi.mocked(TestBed.inject(Router).navigate);
    navigate.mockClear();
    component.newPost = { title: 'Test story', label: component.communityList[0], content: 'First draft' };
    component.createNewPost();
    return { add, navigate, result };
  }

  it('keeps the submitted draft intact until a failed request can be retried', async () => {
    const { add, navigate, result } = publish();
    const form = fixture.debugElement.query(By.css('form'));
    const editor = fixture.debugElement.query(By.directive(EditorComponent)).componentInstance;
    const controls = () => form.queryAll(By.css('input, select, button'))
      .map(control => control.nativeElement.matches(':disabled'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(controls()).toEqual([true, true, true, true]);
    expect(editor.disabled).toBe(true);
    component.createNewPost();
    component.cancelNewPost(new Event('click'));
    expect(add).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();

    result.error({ status: 500 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(form.query(By.css('[role="alert"]')).nativeElement.textContent).toContain('Failed to create post');
    expect(controls()).toEqual([false, false, false, false]);
    expect(editor.disabled).toBe(false);
    expect(component.newPost.content).toBe('First draft');
    const retry = new Subject<Post>();
    add.mockReturnValue(retry);
    component.createNewPost();
    expect(add).toHaveBeenCalledTimes(2);
    retry.next({ id: 42 });
    expect(navigate).toHaveBeenCalledWith(['/explore']);
  });

  it('lets the publish request finish after leaving without redirecting the next screen', () => {
    const navigate = vi.mocked(TestBed.inject(Router).navigate);
    navigate.mockClear();
    component.newPost = { title: 'Test story', label: component.communityList[0], content: 'First draft' };
    component.createNewPost();
    const http = TestBed.inject(HttpTestingController);
    const post = http.expectOne(req => req.method === 'POST' && req.url.endsWith('/api/new-post'));
    fixture.destroy();
    expect(post.cancelled).toBe(false);
    post.flush({ id: 42 });
    expect(navigate).not.toHaveBeenCalled();
    http.verify();
  });
});
