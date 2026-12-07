import { describe, expect, it } from 'vitest';
import { addDaysToDateStr, getTodayIst, validateFileDate } from '../src/data';

describe('IST date gate and midnight grace rule', () => {
  it('computes today in Asia/Kolkata properly across UTC boundaries', () => {
    // 2026-12-07 20:00:00 UTC is 2026-12-08 01:30:00 IST
    const utcEvening = new Date('2026-12-07T20:00:00.000Z');
    expect(getTodayIst(utcEvening)).toBe('2026-12-08');
  });

  it('allows today and blocks yesterday or tomorrow without saved progress', () => {
    // 2026-12-08 10:00 IST = 2026-12-08T04:30:00Z
    const now = new Date('2026-12-08T04:30:00.000Z');
    const today = getTodayIst(now);
    const yesterday = addDaysToDateStr(today, -1);
    const tomorrow = addDaysToDateStr(today, 1);

    expect(validateFileDate(today, { now })).toEqual({
      allowed: true,
      viaMidnightGrace: false,
    });

    const yestRes = validateFileDate(yesterday, { now, hasSavedProgress: false });
    expect(yestRes.allowed).toBe(false);
    expect(yestRes.message).toBe(
      'This file is for 7 Dec. Today is 8 Dec. Ask your lead for today\'s file.'
    );

    const tomRes = validateFileDate(tomorrow, { now, hasSavedProgress: true });
    expect(tomRes.allowed).toBe(false);
    expect(tomRes.message).toBe(
      'This file is for 9 Dec. Today is 8 Dec. Ask your lead for today\'s file.'
    );
  });

  it('allows resuming yesterday file within 12 hours after midnight IST', () => {
    // 2026-12-08 09:00 IST = 2026-12-08T03:30:00Z
    const morning = new Date('2026-12-08T03:30:00.000Z');
    const resMorning = validateFileDate('2026-12-07', {
      now: morning,
      hasSavedProgress: true,
    });
    expect(resMorning).toEqual({
      allowed: true,
      viaMidnightGrace: true,
    });

    // 2026-12-08 12:30 IST = 2026-12-08T07:00:00Z (past 12h grace)
    const afternoon = new Date('2026-12-08T07:00:00.000Z');
    const resAfternoon = validateFileDate('2026-12-07', {
      now: afternoon,
      hasSavedProgress: true,
    });
    expect(resAfternoon.allowed).toBe(false);
  });
});

