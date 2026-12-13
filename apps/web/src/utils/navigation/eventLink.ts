// The full address of an event's page, for sharing and calendars. Only the
// path: nothing else that happens to be in the address bar.
export const eventLink = (path: string) => `${window.location.origin}${path}`;
