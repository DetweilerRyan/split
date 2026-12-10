/** The months as a receipt prints them, from January. */
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The days of the week as a receipt prints them, from Monday, as `Temporal` counts from 1. */
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A receipt's printed time, such as "Fri, Mar 6, 9:45 PM", with no year. */
const printedTime = /^(\w{3}), (\w{3}) (\d{1,2}), (\d{1,2}):(\d{2}) (AM|PM)$/;

/** A number written with two digits, as an ISO date or time writes it. */
function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * A time a receipt prints with no year, such as "Fri, Mar 6, 9:45 PM", as an assistant reading it
 * writes it for the room: `YYYY-MM-DDTHH:MM`, in the latest year from 2026 back whose date falls on
 * the printed weekday.
 */
export function readPrintedTime(printed: string): string {
  const [, weekday, month, day, hour, minute, half] = printedTime.exec(printed) ?? [];
  const monthIndex = months.indexOf(month ?? '');
  if (weekday === undefined || monthIndex === -1 || day === undefined || hour === undefined) {
    throw new Error(`"${printed}" isn't a printed time such as "Fri, Mar 6, 9:45 PM".`);
  }
  const year = Array.from({ length: 28 }, (_, back) => 2026 - back).find(
    (candidate) =>
      weekdays[
        Temporal.PlainDate.from({ year: candidate, month: monthIndex + 1, day: Number(day) })
          .dayOfWeek - 1
      ] === weekday,
  );
  if (year === undefined) throw new Error(`No year puts ${month} ${day} on a ${weekday}.`);
  const hours = (Number(hour) % 12) + (half === 'PM' ? 12 : 0);
  return `${year}-${twoDigits(monthIndex + 1)}-${twoDigits(Number(day))}T${twoDigits(hours)}:${minute}`;
}
