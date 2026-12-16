import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
// classes
import { User } from 'src/app/models/user';
import { AuthService } from 'src/app/services/auth.service';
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

  user: User;
  message: string ="";
  oldPassword:string = "";
  @Input() url: string | ArrayBuffer | null | undefined;
Update: any;


  constructor(private router: Router, private route: ActivatedRoute, private userService: UserService, private authService: AuthService) {
    this.user = new User();
  }

  ngOnInit() {
    this.getUser();
	}

	// getUser(userId: number): void {
	getUser(): void {
    const uid = Number(this.authService.getUid());
    this.userService.getUserById(uid).subscribe(
      (data) => {
        // this.user = data;
        this.user.email = data.email;
        this.user.first = data.first;
        this.user.last = data.last;
        this.user.id = data.id;
        // The form has no bio/username inputs; keep them so saving does not clear them.
        this.user.bio = data.bio;
        this.user.username = data.username;
        console.log("gerUserData return: ", this.user);
      }
    )
	}
	
  
  goToHome() {
    this.router.navigate(['/explore']);
  }

  updateProfile() {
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
    this.userService.updateUser(payload as User).subscribe(
      (response:any) => {
        console.log("updateProfile response = " + response.message);
        // alert('Profile updated successfully');
        this.message = response.message;
        this.router.navigate(['update-profile']);
      },
      (error:any) => {
        this.message = error?.error?.error || 'Update failed. Please check your information and try again.';
      }
    );
  }
  // updateProfile(): void {		
	// 	this.userService.updateUser(this.user).subscribe(success=> {this.goBack();});
	// }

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
