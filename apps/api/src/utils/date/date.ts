// How long an emailed link works.
export const TEN_MINUTES_MS = 10 * 60 * 1000;
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Passed into services, so tests can move time forward.
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
