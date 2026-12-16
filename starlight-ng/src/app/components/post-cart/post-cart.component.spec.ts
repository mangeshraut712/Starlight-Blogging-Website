import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { MatDialogModule } from '@angular/material/dialog';

import { PostCartComponent } from './post-cart.component';

describe('PostCartComponent', () => {
  let component: PostCartComponent;
  let fixture: ComponentFixture<PostCartComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule, HttpClientTestingModule, FormsModule, MatDialogModule],
      declarations: [ PostCartComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(PostCartComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('shows decoded comment text while retaining the encoded edit value', async () => {
    const comment = {
      id: 12,
      body: 'Use &lt;strong&gt; &amp; examples.',
      display_body: 'Use <strong> & examples.',
    };
    component.seeComments = true;
    component.comments = [comment];
    fixture.detectChanges();
    await fixture.whenStable();
    const content = fixture.nativeElement.querySelector('.comment-post');
    expect(content).not.toBeNull();
    expect(content.textContent).toContain('Use <strong> & examples.');
    expect(content.querySelector('strong')).toBeNull();
    component.editComment(comment);
    expect(component.editingCommentText).toBe(comment.body);
  });
});
