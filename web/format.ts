// How dates and amounts are shown to people. The checks keep their own formats.
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// "2027-03-15" becomes "March 15, 2027", wherever it appears in a sentence.
export const readableDates = (text: string) =>
  text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, year, month, day) =>
    MONTHS[month - 1] ? `${MONTHS[month - 1]} ${Number(day)}, ${year}` : all,
  );

export const money = (amount: number) => `$${amount.toLocaleString("en-US")}`;
