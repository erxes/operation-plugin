import { stored, useFormat } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useLayoutEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { Dates } from './reschedule.ts';
import {
  dayWidthOf,
  daysBetween,
  SCALES,
  spanOf,
  startOfDay,
  stepFocus,
  windowOf,
} from './timelineScale.ts';

/** The scale picked last, kept in this browser. */
const scaleState = stored({
  key: 'erxes:operation:timeline-scale',
  schema: z.enum(SCALES),
  initial: 'weeks',
});

/** The window: its scale (kept), the day it centres on, and where the grid scrolls to. */
export const useTimelineWindow = () => {
  const [scale, setScale] = useAtom(scaleState);
  const [today] = useState(() => startOfDay(new Date()));
  const [focus, setFocus] = useState(today);
  const scroller = useRef<HTMLDivElement>(null);
  const window = windowOf(scale, focus);
  const from = window.from.getTime();

  // A new window opens a week before the day it centres on.
  useLayoutEffect(() => {
    scroller.current?.scrollTo({
      left: Math.max(0, (daysBetween(new Date(from), focus) - 7) * dayWidthOf(scale)),
    });
  }, [from, focus, scale]);

  return {
    window,
    scroller,
    today,
    setScale,
    step: (direction: 1 | -1) => setFocus(stepFocus(scale, focus, direction)),
    showToday: () => setFocus(today),
    show: (day: Date) => setFocus(startOfDay(day)),
  };
};

/** `Mar 3 – Mar 7`, or one day for a task with one date. */
export const useFormatDates = () => {
  const { date } = useFormat();

  return (dates: Dates) => {
    const span = spanOf(dates);

    if (!span) return '';

    const start = date(span.start, 'MMM d');

    return span.start.getTime() === span.end.getTime()
      ? start
      : `${start} – ${date(span.end, 'MMM d')}`;
  };
};
