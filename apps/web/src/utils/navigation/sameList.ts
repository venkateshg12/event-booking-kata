// History state for a navigation that only refines the list on screen: a
// filter or another page of it. Text still being typed in a filter box
// survives these and no other navigation.
export const SAME_LIST = { sameList: true } as const;

export const isSameList = (state: unknown) =>
  (state as { sameList?: unknown } | null)?.sameList === true;
