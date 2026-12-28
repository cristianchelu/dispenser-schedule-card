import { memoize } from "./memoize";
import type { HomeAssistant } from "./types/ha";

/** Whether a language uses a 12-hour clock; the browser's own if empty. */
const usesAmPm = memoize(
  (language) =>
    !!new Intl.DateTimeFormat(language || undefined, {
      hour: "numeric",
    }).resolvedOptions().hour12
);

const amPmFormat = memoize(
  (language) =>
    new Intl.DateTimeFormat(language, {
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h12",
      timeZone: "UTC",
    })
);

/** A time of day on the clock set in the user's HA profile. */
export function formatTime(
  hour: number,
  minute: number,
  { language, time_format }: HomeAssistant["locale"]
): string {
  const amPm =
    time_format === "12" ||
    (time_format === "language" && usesAmPm(language)) ||
    (time_format === "system" && usesAmPm(""));
  return amPm
    ? amPmFormat(language).format(Date.UTC(2000, 0, 1, hour, minute))
    : `${hour}:${minute.toString().padStart(2, "0")}`;
}
