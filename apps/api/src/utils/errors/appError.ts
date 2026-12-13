import type { appErrorCode } from '../../constants/appErrorCode.js';
import type { HttpStatusCode } from '../../constants/http.js';

// An error we expect, which knows which HTTP status it should become.
// `errorCode` lets the frontend tell cases apart (e.g. "token expired").
export class AppError extends Error {
  constructor(
    public readonly statusCode: HttpStatusCode,
    message: string,
    public readonly errorCode?: appErrorCode,
    // The input it is about, so a form can show the message under it.
    public readonly field?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
