import { config } from "../config.js";

export function getBangkokDayKey(date = new Date()) {
  // Use Intl.DateTimeFormat to get date in Bangkok timezone
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(date); // Returns YYYY-MM-DD format
}

export function getBangkokTime(date = new Date()) {
  return new Date(date.toLocaleString("en-US", { timeZone: config.timezone }));
}

export function now() {
  return new Date();
}
