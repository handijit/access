import { addDays, zonedTimeToInstant } from "@handijitcom/date";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The instant a calendar day starts in the company's time zone, as the journal's filter takes
 * it; `next` the start of the following day. Null for a value that is not a day (an empty
 * filter field).
 */
const dayStart = (
  day: string,
  timeZone: string,
  next = false
): string | null => {
  if (!DAY.test(day)) return null;
  return new Date(
    zonedTimeToInstant(next ? addDays(day, 1) : day, "00:00", { timeZone })
  ).toISOString();
};

export { dayStart };
