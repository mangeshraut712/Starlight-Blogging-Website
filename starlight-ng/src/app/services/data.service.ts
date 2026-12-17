import { Injectable } from '@angular/core';
import communities from '../communities.json';

@Injectable({ providedIn: 'root' })
export class DataService {
  communityList: string[] = [...communities];
}
