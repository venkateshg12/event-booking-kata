// A failure that no retry can fix: the booking is gone, the address is
// bad, the payload is malformed. The job fails at once (BullMQ's
// UnrecoverableError, platform/03 §5); anything else thrown is retried.
export class PermanentJobError extends Error {
  override name = 'PermanentJobError';
}
