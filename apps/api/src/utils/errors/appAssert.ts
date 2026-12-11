import type { appErrorCode } from '../../constants/appErrorCode.js';
import type { HttpStatusCode } from '../../constants/http.js';
import { AppError } from './appError.js';

// "This must be true, otherwise respond with this error."
export function appAssert(
  condition: unknown,
  statusCode: HttpStatusCode,
  message: string,
  errorCode?: appErrorCode,
): asserts condition {
  if (!condition) throw new AppError(statusCode, message, errorCode);
}
