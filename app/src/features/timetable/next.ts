// Next catchable train from the Busan Metro timetable (data/timetable.json, scripts/fetch-timetable.mjs).
import timetable from "../../data/timetable.json";

/** API dayType: 1 weekday, 2 Saturday, 3 Sunday/holiday. */
export type DayType = "1" | "2" | "3";

// ponytail: public holidays count as weekdays; add a holiday list if wrong-day departures show up.
export function dayTypeOf(d: Date): DayType {
  return d.getDay() === 0 ? "3" : d.getDay() === 6 ? "2" : "1";
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export interface NextTrain {
  departs: string; // HH:MM at the boarding station
  waitMin: number; // minutes on the platform after arriving there
  arrives: string; // HH:MM at the alighting station
}

/**
 * First train on `from -> to` that can be caught when the rider reaches `from` `minutesBefore` minutes
 * after `now` (earlier legs: light rail + transfer walk). Null after the last train.
 */
export function nextTrain(from: string, to: string, now: Date, minutesBefore: number): NextTrain | null {
  const leg = timetable.legs.find((l) => l.from === from && l.to === to);
  const station = (timetable.stations as Record<string, { departures: Record<string, string[]> }>)[from];
  const times = station?.departures[dayTypeOf(now)];
  if (!leg || !times) return null;
  const ready = now.getHours() * 60 + now.getMinutes() + minutesBefore;
  const departs = times.find((t) => toMin(t) >= ready);
  if (!departs) return null;
  return {
    departs,
    waitMin: toMin(departs) - ready,
    arrives: toHHMM(toMin(departs) + Math.round(leg.rideSeconds / 60)),
  };
}
