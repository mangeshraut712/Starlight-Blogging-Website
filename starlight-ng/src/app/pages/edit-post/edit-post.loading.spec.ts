import { Component, Input, forwardRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { EditPostComponent } from './edit-post.component';
import { Post } from 'src/app/models/post';
import { AuthService } from 'src/app/services/auth.service';
import { DataService } from 'src/app/services/data.service';
import { PostService } from 'src/app/services/post.service';

/** Stands in for the TinyMCE editor so the form can bind ngModel without loading it. */
@Component({
  selector: 'editor',
  standalone: false,
  template: '',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => EditorStub), multi: true }],
})
class EditorStub implements ControlValueAccessor {
  @Input() init: unknown;
  @Input() outputFormat = '';
  writeValue(): void {}
  registerOnChange(): void {}
  registerOnTouched(): void {}
}

const MY_ID = 7;
const mine = (id: number) => ({ id, title: 'My story ' + id, content: 'Body ' + id, author_id: MY_ID, label: 'News' }) as Post;
const theirs = (id: number) => ({ ...mine(id), author_id: 99 }) as Post;

describe('EditPostComponent loading', () => {
  let params: BehaviorSubject<{ id: string }>;
  let byId: Map<number, () => Observable<Post>>;
  let getCalls: number[];
  let updateCalls: number[];
  let uid: string | null;
  let fixture: ComponentFixture<EditPostComponent>;
  let component: EditPostComponent;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const form = () => (fixture.nativeElement as HTMLElement).querySelector('form');

  beforeEach(async () => {
    params = new BehaviorSubject({ id: '1' });
    byId = new Map<number, () => Observable<Post>>([[1, () => of(mine(1))], [2, () => of(mine(2))], [3, () => of(theirs(3))]]);
    getCalls = [];
    updateCalls = [];
    uid = String(MY_ID);

    await TestBed.configureTestingModule({
      declarations: [EditPostComponent, EditorStub],
      imports: [FormsModule],
      providers: [
        { provide: ActivatedRoute, useValue: { params } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: DataService, useValue: { communityList: [] } },
        { provide: AuthService, useValue: { isLoggedIn: () => !!uid, getUid: () => uid } },
        {
          provide: PostService,
          useValue: {
            getPost: (id: number) => {
              getCalls.push(id);
              return byId.get(id)?.() ?? throwError(() => ({ status: 404 }));
            },
            updatePost: (id: number) => {
              updateCalls.push(id);
              return of({});
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EditPostComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens my own post in the form', () => {
    expect(component.post.title).toBe('My story 1');
    expect(component.loadFailed).toBe(false);
    expect(form()).not.toBeNull();
  });

  it('hides the form and blocks saving when the post cannot be loaded', () => {
    params.next({ id: '404' });
    fixture.detectChanges();
    expect(component.loadFailed).toBe(true);
    expect(form()).toBeNull();
    expect(text()).toContain('Post not found');
    expect(text()).toContain('Back to explore');

    component.post = { title: 'Typed anyway', content: 'text' } as Post;
    component.savePost();
    expect(updateCalls).toEqual([]);
  });

  it("refuses to open someone else's post instead of failing only on save", () => {
    params.next({ id: '3' });
    fixture.detectChanges();
    expect(component.loadFailed).toBe(true);
    expect(form()).toBeNull();
    expect(text()).toContain('You can only edit your own posts.');
    expect(component.post.title).toBeUndefined();
  });

  it('does not request a post for a non-numeric id', () => {
    params.next({ id: 'abc' });
    fixture.detectChanges();
    expect(getCalls).toEqual([1]);
    expect(component.loadFailed).toBe(true);
  });

  it('starts clean after a failed post when moving to a good one', () => {
    params.next({ id: '404' });
    fixture.detectChanges();
    params.next({ id: '2' });
    fixture.detectChanges();
    expect(component.loadFailed).toBe(false);
    expect(component.errorMessage).toBe('');
    expect(component.post.title).toBe('My story 2');
    expect(form()).not.toBeNull();
  });

  it('drops a late reply for the post we already left', () => {
    const slow = new Subject<Post>();
    byId.set(5, () => slow);
    params.next({ id: '5' });
    params.next({ id: '2' });
    slow.next(mine(5));
    fixture.detectChanges();
    expect(component.postId).toBe(2);
    expect(component.post.title).toBe('My story 2');
  });

  it('saves to the post that is open', () => {
    params.next({ id: '2' });
    fixture.detectChanges();
    component.savePost();
    expect(updateCalls).toEqual([2]);
  });
});
