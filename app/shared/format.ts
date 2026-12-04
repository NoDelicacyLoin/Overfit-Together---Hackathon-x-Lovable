export const money = (n: number | null) =>
  n === null
    ? "Unknown"
    : new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n);
export const number = (n: number | null, digits = 2) =>
  n === null
    ? "Unknown"
    : new Intl.NumberFormat("en-GB", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      }).format(n);
export const dateTime = (value?: string) =>
  value
    ? new Date(value).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Not recorded";

export const percent = (n: number | null, digits = 2) =>
  n === null ? "Unknown" : number(n, digits) + "%";
