import { ChangeDetectorRef, Component, Input, OnInit, ChangeDetectionStrategy, ViewChild } from '@angular/core';
import { NgForm } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
// classes
import { User } from 'src/app/models/user';
// services
import { UserService } from 'src/app/services/user.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-update-profile',
  standalone: false,
  templateUrl: './update-profile.component.html',
  styleUrls: ['./update-profile.component.css']
})
export class UpdateProfileComponent implements OnInit {

  user?: User;
  loadFailed = false;
  saving = false;
  message: string ="";
  oldPassword = '';
  @ViewChild(NgForm) private profileForm?: NgForm;
  @Input() url: string | ArrayBuffer | null | undefined;

  constructor(
    private router: Router,
    private userService: UserService,
    private changeDetector: ChangeDetectorRef
  ) {}

  ngOnInit() {
    this.getUser();
  }

  getUser(): void {
    this.loadFailed = false;
    this.userService.getUserData().subscribe({
      next: (profile: User | null) => {
        if (!profile || !Number.isInteger(profile.id) ||
            typeof profile.email !== 'string' || typeof profile.first !== 'string' ||
            typeof profile.last !== 'string' || typeof profile.bio !== 'string' ||
            (profile.username !== null && typeof profile.username !== 'string')) {
          this.showLoadError();
          return;
        }
        const { id, email, first, last, bio, username } = profile;
        this.user = { id, email, first, last, bio, username: username ?? '' };
        this.changeDetector.markForCheck();
      },
      error: () => {
        this.showLoadError();
      }
    });
  }

  private showLoadError(): void {
    this.user = undefined;
    this.loadFailed = true;
    this.changeDetector.markForCheck();
  }

  goToHome() {
    this.router.navigate(['/explore']);
  }

  updateProfile() {
    if (!this.user || this.saving) return;
    this.saving = true;
    this.message = '';
    const payload: Record<string, string> = {
      first: this.user.first || '',
      last: this.user.last || '',
      bio: this.user.bio || '',
      username: this.user.username || ''
    };
    if (this.user.password) {
      payload['password'] = this.user.password;
      payload['old_password'] = this.oldPassword;
    }
    this.userService.updateUser(payload as User).pipe(
      finalize(() => {
        this.saving = false;
        this.changeDetector.markForCheck();
      })
    ).subscribe({
      next: response => {
        this.profileForm?.controls['oldPassword']?.reset('');
        this.profileForm?.controls['password']?.reset('');
        this.message = response.message;
      },
      error: error => {
        this.message = error?.error?.error || 'Update failed. Please check your information and try again.';
      }
    });
  }

  onSelectFile(event:any) {
    if (event.target.files && event.target.files[0]) {
      var reader = new FileReader();

      reader.readAsDataURL(event.target.files[0]); // read file as data url

      reader.onload = (event) => { // called once readAsDataURL is completed
        if(event.target) {
          this.url = event.target.result;
        }
      }
    }
  }

}
