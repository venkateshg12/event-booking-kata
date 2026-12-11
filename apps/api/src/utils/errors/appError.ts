import type { HttpStatusCode } from '../../constants/http.js';

// An error we expect, which knows which HTTP status it should become.
export class AppError extends Error {
  constructor(
    public readonly statusCode: HttpStatusCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
