import type { HttpErrorResponse } from '@angular/common/http';

export function commentErrorMessage(error: HttpErrorResponse, fallback: string): string {
  if (error?.status === 400 && error.error?.error === 'Comment is too long') {
    return 'Shorten your comment to 1,000 characters or fewer.';
  }
  return fallback;
}
