// At or below this many seats, cards say "Only n left" in amber (docs/design.md §3).
export const FEW_SEATS = 10;

export const formatSeats = (seats: number) => {
  if (seats === 0) return 'Sold out';
  if (seats <= FEW_SEATS) return `Only ${seats} left`;
  return `${seats} seats left`;
};
