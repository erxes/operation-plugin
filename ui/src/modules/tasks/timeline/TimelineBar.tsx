import { cn } from 'erxes-ui';
import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { taskRef } from '~/lib/format.ts';
import type { Task } from '~/lib/types.ts';
import { type Dates, type Edit, reschedule } from './reschedule.ts';
import { dayWidthOf, placeOf, spanOf, type TimelineWindow } from './timelineScale.ts';

type Drag = { edit: Edit; x: number; days: number };

/** Arrow keys move a day, with Shift a week. */
const keyDays = (event: KeyboardEvent) => {
  const step = event.shiftKey ? 7 : 1;

  if (event.key === 'ArrowRight') return step;

  if (event.key === 'ArrowLeft') return -step;

  return 0;
};

type BarProps = {
  task: Task;
  teamKey: string | undefined;
  color: string;
  window: TimelineWindow;
  format: (dates: Dates) => string;
  /** Without it the bar only opens the task. */
  onChange?: (dates: Dates) => void;
  onOpen: () => void;
};

/** Pointer drags and arrow keys on the bar and its two ends; the bar shows the dates as they go. */
const useBarDrag = ({
  task,
  window,
  onChange,
  onOpen,
}: Pick<BarProps, 'task' | 'window' | 'onChange' | 'onOpen'>) => {
  const [drag, setDrag] = useState<Drag | null>(null);
  // A drag ends in a click on the bar; that click must not open the task.
  const dragged = useRef(false);
  const dayWidth = dayWidthOf(window.scale);

  const start = (edit: Edit) => (event: PointerEvent<HTMLElement>) => {
    if (!onChange || event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    event.stopPropagation();
    dragged.current = false;
    setDrag({ edit, x: event.clientX, days: 0 });
  };

  const move = (event: PointerEvent) => {
    if (!drag) return;

    const days = Math.round((event.clientX - drag.x) / dayWidth);

    if (days !== drag.days) {
      dragged.current = true;
      setDrag({ ...drag, days });
    }
  };

  const end = () => {
    if (!drag) return;

    const dates = reschedule(task, drag.edit, drag.days);

    setDrag(null);

    if (dates) onChange?.(dates);
  };

  // The browser took the gesture over (a touch scroll): drop it unsaved.
  const cancel = () => setDrag(null);

  const key = (edit: Edit) => (event: KeyboardEvent) => {
    const days = keyDays(event);
    const dates = days ? reschedule(task, edit, days) : null;

    if (!dates || !onChange) return;

    event.preventDefault();
    onChange(dates);
  };

  const click = () => {
    if (dragged.current) {
      dragged.current = false;

      return;
    }

    onOpen();
  };

  const shown = (drag && reschedule(task, drag.edit, drag.days)) ?? task;

  return { drag, shown, start, move, end, cancel, key, click };
};

/** One end of a bar: drag it, or focus it and press the arrow keys, to change that date. */
const BarEnd = ({
  label,
  className,
  onPointerDown,
  onKeyDown,
}: {
  label: string;
  className: string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}) => (
  <button
    type="button"
    aria-label={label}
    className={cn(
      'absolute inset-y-0 w-2 cursor-ew-resize touch-none rounded-sm focus-visible:bg-(--item-color)',
      className,
    )}
    onPointerDown={onPointerDown}
    onKeyDown={onKeyDown}
  />
);

type EndHandlers = {
  onPointerDown: (edit: Edit) => (event: PointerEvent<HTMLElement>) => void;
  onKeyDown: (edit: Edit) => (event: KeyboardEvent) => void;
};

/** Both ends of a bar, outside a short one so the bar itself stays draggable. */
const BarEnds = ({
  name,
  place,
  narrow,
  onPointerDown,
  onKeyDown,
}: EndHandlers & {
  name: string;
  place: { cutStart: boolean; cutEnd: boolean };
  narrow: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      {!place.cutStart && (
        <BarEnd
          label={t('timeline-start-handle', 'Start of {{name}}', { name })}
          className={narrow ? '-left-2' : 'left-0'}
          onPointerDown={onPointerDown('start')}
          onKeyDown={onKeyDown('start')}
        />
      )}
      {!place.cutEnd && (
        <BarEnd
          label={t('timeline-end-handle', 'Due date of {{name}}', { name })}
          className={narrow ? '-right-2' : 'right-0'}
          onPointerDown={onPointerDown('end')}
          onKeyDown={onKeyDown('end')}
        />
      )}
    </>
  );
};

/** Where the bar sits in the window, or null when it is outside it and not being dragged. */
const layoutOf = (dates: Dates, window: TimelineWindow, dragging: boolean) => {
  const span = spanOf(dates);
  const place = span && placeOf(span, window, dragging);

  if (!place?.visible) return null;

  const dayWidth = dayWidthOf(window.scale);

  return {
    place,
    left: `${place.left * dayWidth}px`,
    width: `${Math.max(place.days * dayWidth, 6)}px`,
    // Too short to hold its name: the name follows the bar, or leads it near the window's end.
    narrow: place.days * dayWidth < 72,
    nameBefore: (window.days - place.left - place.days) * dayWidth < 160,
  };
};

/** A task's bar: drag it to move its dates, drag an end to change one; click opens the task. */
export const TimelineBar = ({
  task,
  teamKey,
  color,
  window,
  format,
  onChange,
  onOpen,
}: BarProps) => {
  const { drag, shown, start, move, end, cancel, key, click } = useBarDrag({
    task,
    window,
    onChange,
    onOpen,
  });

  const layout = layoutOf(shown, window, drag !== null);

  if (!layout) return null;

  const { place, narrow, nameBefore } = layout;

  const cssVariables: Record<`--${string}`, string> = {
    '--bar-left': layout.left,
    '--bar-width': layout.width,
    '--item-color': color,
  };

  const name = `${taskRef(teamKey, task.number)} ${task.name}`;
  const dates = format(shown);

  return (
    <div
      className="group absolute inset-y-1.5 left-(--bar-left) w-(--bar-width)"
      style={cssVariables}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={cancel}
    >
      <button
        type="button"
        title={`${name}\n${dates}`}
        aria-label={`${name}, ${dates}`}
        aria-describedby={onChange ? 'operation-timeline-help' : undefined}
        className={cn(
          'flex size-full items-center overflow-hidden rounded-md border border-(--item-color) bg-(--item-color)/15 px-2 text-left text-xs text-foreground',
          place.cutStart && 'rounded-l-none border-l-0',
          place.cutEnd && 'rounded-r-none border-r-0',
          onChange && 'cursor-grab touch-none',
          drag && 'cursor-grabbing shadow-md',
        )}
        onPointerDown={start('move')}
        onKeyDown={key('move')}
        onClick={click}
      >
        {!narrow && <span className="truncate">{task.name}</span>}
      </button>
      {narrow && (
        <span
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-xs text-muted-foreground',
            nameBefore ? 'right-full mr-3' : 'left-full ml-3',
          )}
        >
          {task.name}
        </span>
      )}
      {onChange && (
        <BarEnds name={name} place={place} narrow={narrow} onPointerDown={start} onKeyDown={key} />
      )}
      {drag && (
        <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-1 whitespace-nowrap rounded-sm bg-foreground px-1.5 py-0.5 text-xs text-background">
          {dates}
        </span>
      )}
    </div>
  );
};
