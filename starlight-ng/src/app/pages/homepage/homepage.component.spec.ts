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
