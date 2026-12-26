import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { UpdateProfileComponent } from './update-profile.component';

describe('UpdateProfileComponent', () => {
  let component: UpdateProfileComponent;
  let fixture: ComponentFixture<UpdateProfileComponent>;

  const profile = {
    id: 7, first: 'Ada', last: 'Lovelace', email: 'ada@example.org',
    bio: 'Writes about engines', username: 'ada',
  };

  function control<T extends HTMLElement>(selector: string): T {
    const element = (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
    if (!element) throw new Error(`Missing profile control: ${selector}`);
    return element;
  }

  afterEach(() => { vi.restoreAllMocks(); });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RouterTestingModule, HttpClientTestingModule, FormsModule],
      declarations: [ UpdateProfileComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(UpdateProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('prevents saving until the current profile loads', () => {
    const http = TestBed.inject(HttpTestingController);
    const load = http.expectOne(req => req.url.endsWith('/api/current_user'));
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="status"]')).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).querySelector('form')).toBeNull();
    component.updateProfile();
    http.expectNone(req => req.method === 'PUT');
    load.flush(profile);
  });

  it('keeps the editor unavailable after failure and restores it on retry', async () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.endsWith('/api/current_user'))
      .flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain('Could not load');
    expect((fixture.nativeElement as HTMLElement).querySelector('form')).toBeNull();
    control<HTMLButtonElement>('button').click();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="status"]')).toBeTruthy();
    const retry = http.expectOne(req => req.url.endsWith('/api/current_user'));
    retry.flush({ ...profile, username: null });
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#inputEmail')?.value).toBe('ada@example.org');
    expect((fixture.nativeElement as HTMLElement).querySelector('form')).toBeTruthy();
    http.verify();
  });

  it('rejects incomplete profile responses instead of saving blank fields', async () => {
    const http = TestBed.inject(HttpTestingController);
    const { id, first, last, email, username } = profile;
    for (const response of [{ id, bio: 'Existing bio' }, { id, first, last, email, username }, null]) {
      http.expectOne(req => req.url.endsWith('/api/current_user')).flush(response);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('form')).toBeNull();
      component.updateProfile();
      http.expectNone(req => req.method === 'PUT');
      control<HTMLButtonElement>('button').click();
      fixture.detectChanges();
    }
    http.expectOne(req => req.url.endsWith('/api/current_user')).flush(profile);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(control<HTMLInputElement>('#first-name').value).toBe('Ada');
    expect(control<HTMLInputElement>('#last-name').value).toBe('Lovelace');
    http.verify();
  });

  it('allows only one pending update and restores the draft for retry', async () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.endsWith('/api/current_user')).flush(profile);
    fixture.detectChanges();
    await fixture.whenStable();
    const first = control<HTMLInputElement>('#first-name');
    const submit = control<HTMLButtonElement>('button[type="submit"]');
    first.value = 'Augusta';
    first.dispatchEvent(new Event('input'));
    submit.click();
    fixture.detectChanges();
    component.updateProfile();
    const feedback = control('[role="alert"]');
    const requests = http.match(req => req.method === 'PUT');
    expect(requests.length).toBe(1);
    expect(first.matches(':disabled')).toBe(true);
    expect(submit.matches(':disabled')).toBe(true);
    requests[0].flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(first.matches(':disabled')).toBe(false);
    expect(first.value).toBe('Augusta');
    expect(feedback.textContent).toContain('Update failed');
    submit.click();
    fixture.detectChanges();
    expect(feedback.textContent).not.toContain('Update failed');
    const retry = http.expectOne(req => req.method === 'PUT');
    expect(retry.request.body.first).toBe('Augusta');
    retry.flush({ message: 'Updated' });
    fixture.detectChanges();
    expect(feedback.textContent).toContain('Updated');
    expect(submit.matches(':disabled')).toBe(false);
    http.verify();
  });

  it('leaves a later name edit independent of a completed password change', async () => {
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.endsWith('/api/current_user')).flush(profile);
    fixture.detectChanges();
    await fixture.whenStable();
    const inputs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input[type="password"]'));
    expect(inputs.length).toBe(2);
    inputs.forEach((input, index) => {
      input.value = 'example-' + index;
      input.dispatchEvent(new Event('input'));
    });
    const submit = control<HTMLButtonElement>('button[type="submit"]');
    submit.click();
    const save = http.expectOne(req => req.method === 'PUT');
    expect(save.request.body).toMatchObject({ old_password: 'example-0', password: 'example-1' });
    save.flush({ message: 'Updated' });
    fixture.detectChanges();
    await fixture.whenStable();
    const first = control<HTMLInputElement>('#first-name');
    first.value = 'Augusta';
    first.dispatchEvent(new Event('input'));
    submit.click();
    const rename = http.expectOne(req => req.method === 'PUT');
    expect(rename.request.body.first).toBe('Augusta');
    expect(rename.request.body).not.toHaveProperty('password');
    expect(rename.request.body).not.toHaveProperty('old_password');
    expect(inputs.map(input => input.value)).toEqual(['', '']);
    rename.flush({ message: 'Updated' });
    http.verify();
  });

  it('does not redirect back to the editor when an update finishes after Cancel', () => {
    const http = TestBed.inject(HttpTestingController);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.expectOne(req => req.url.endsWith('/api/current_user')).flush(profile);
    fixture.detectChanges();
    component.updateProfile();
    const save = http.expectOne(req => req.method === 'PUT');
    fixture.detectChanges();
    control<HTMLButtonElement>('form button[type="button"]').click();
    expect(navigate).toHaveBeenCalledWith(['/explore']);
    save.flush({ message: 'Updated' });
    expect(navigate).toHaveBeenCalledTimes(1);
    http.verify();
  });

  it('keeps the loaded bio and username when saving the profile', async () => {
    const http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.expectOne((req) => req.method === 'GET' && req.url.endsWith('/api/current_user')).flush(profile);

    fixture.detectChanges();
    await fixture.whenStable();
    const first = control<HTMLInputElement>('#first-name');
    first.value = 'Augusta';
    first.dispatchEvent(new Event('input'));
    control<HTMLButtonElement>('button[type="submit"]').click();

    const put = http.expectOne((req) => req.method === 'PUT' && req.url.endsWith('/api/update-profile'));
    expect(put.request.body.first).toBe('Augusta');
    expect(put.request.body.bio).toBe('Writes about engines');
    expect(put.request.body.username).toBe('ada');
    put.flush({ message: 'ok' });
  });
});
