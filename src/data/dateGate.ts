export const IST_TIMEZONE = 'Asia/Kolkata';
export const MIDNIGHT_GRACE_HOURS = 12;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export interface IstClock {
  dateStr: string; // YYYY-MM-DD
  hour: number;
  minute: number;
}

export function getIstClock(now: Date = new Date()): IstClock {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const lookup = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const rawHour = Number(lookup('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup('minute'));

  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
  };
}

export function getTodayIst(now: Date = new Date()): string {
  return getIstClock(now).dateStr;
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y!, m! - 1, d! + deltaDays);
  const dt = new Date(utc);
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDateShort(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return dateStr;
  }
  const day = parts[2]!;
  const monthIdx = parts[1]! - 1;
  const monthName = SHORT_MONTHS[monthIdx] ?? '';
  return `${day} ${monthName}`.trim();
}

export function formatIstTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: IST_TIMEZONE,
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' IST'
  );
}

export interface DateGateResult {
  allowed: boolean;
  viaMidnightGrace: boolean;
  message?: string;
}

export function validateFileDate(
  fileDate: string,
  options: { now?: Date; hasSavedProgress?: boolean } = {}
): DateGateResult {
  const now = options.now ?? new Date();
  const hasSavedProgress = options.hasSavedProgress ?? false;
  const clock = getIstClock(now);

  if (fileDate === clock.dateStr) {
    return { allowed: true, viaMidnightGrace: false };
  }

  const yesterday = addDaysToDateStr(clock.dateStr, -1);
  const minutesSinceMidnight = clock.hour * 60 + clock.minute;

  if (
    hasSavedProgress &&
    fileDate === yesterday &&
    minutesSinceMidnight < MIDNIGHT_GRACE_HOURS * 60
  ) {
    return { allowed: true, viaMidnightGrace: true };
  }

  return {
    allowed: false,
    viaMidnightGrace: false,
    message: `This file is for ${formatDateShort(fileDate)}. Today is ${formatDateShort(
      clock.dateStr
    )}. Ask your lead for today's file.`,
  };
}

