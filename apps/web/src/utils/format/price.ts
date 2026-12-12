// Prices arrive in paise (DECISIONS E4). This is the only place they become text.

const rupees = (paise: number) => {
  const decimals = paise % 100 === 0 ? 0 : 2; // ₹500, but ₹1.50 not ₹1.5
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(paise / 100);
};

export const formatPrice = (paise: number) => (paise === 0 ? 'Free' : rupees(paise));

// "3 × ₹500 = ₹1,500" in the booking dialog.
export const formatTotal = (tickets: number, paise: number) =>
  paise === 0 ? 'Free' : `${tickets} × ${rupees(paise)} = ${rupees(paise * tickets)}`;
