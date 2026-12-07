export const APP_TIMEZONE = "Asia/Bangkok";
export const APP_TIMEZONE_LABEL = "GMT+7";

type DateFormatOptions = Intl.DateTimeFormatOptions;

export function ensureServerTimezone() {
  if (typeof process !== "undefined" && process.env.TZ !== APP_TIMEZONE) {
    process.env.TZ = APP_TIMEZONE;
  }
}

export function formatDateInAppTimezone(
  date: Date,
  locale: string = "vi-VN",
  options: DateFormatOptions = {},
) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TIMEZONE,
    ...options,
  }).format(date);
}
