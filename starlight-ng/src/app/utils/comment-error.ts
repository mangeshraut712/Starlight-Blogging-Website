import type { HttpErrorResponse } from '@angular/common/http';

export function commentErrorMessage(error: HttpErrorResponse, fallback: string): string {
  if (error?.status === 400 && error.error?.error === 'Comment is too long') {
    return 'Please shorten your comment. The 1,000-character limit applies after formatting, so symbols like & can count as several characters.';
  }
  return fallback;
}
