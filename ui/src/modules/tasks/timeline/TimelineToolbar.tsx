import { IconChevronLeft, IconChevronRight, IconLayoutRows } from '@tabler/icons-react';
import { Button, DropdownMenu, IconTip, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { addDays, SCALES, type Scale, type TimelineWindow } from './timelineScale.ts';
import type { Grouping } from './useTimeline.ts';

type GroupMenuProps = {
  value: Grouping;
  options: readonly Grouping[];
  onChange: (value: Grouping) => void;
};

/** Group the rows by project or milestone, or not at all. */
const GroupMenu = ({ value, options, onChange }: GroupMenuProps) => {
  const { t } = useTranslation('operation');
  const label = t('group-by', 'Group by');

  const names: Record<Grouping, string> = {
    project: t('project', 'Project'),
    milestone: t('milestone', 'Milestone'),
    none: t('no-grouping', 'No grouping'),
  };

  return (
    <DropdownMenu>
      <IconTip label={label}>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="icon" tone="muted" aria-label={label} />}
        >
          <IconLayoutRows className="size-4" />
        </DropdownMenu.Trigger>
      </IconTip>
      <DropdownMenu.Content align="end" className="w-48">
        <DropdownMenu.Label>{label}</DropdownMenu.Label>
        <DropdownMenu.RadioGroup
          value={value}
          onValueChange={(next: string) => {
            const picked = options.find((option) => option === next);

            if (picked) onChange(picked);
          }}
        >
          {options.map((option) => (
            <DropdownMenu.RadioItem key={option} value={option}>
              {names[option]}
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

type ToolbarProps = {
  window: TimelineWindow;
  onScale: (scale: Scale) => void;
  onStep: (direction: 1 | -1) => void;
  onToday: () => void;
  grouping: GroupMenuProps;
};

/** Today, back and forward, the dates shown, the scale and the grouping. */
export const TimelineToolbar = ({ window, onScale, onStep, onToday, grouping }: ToolbarProps) => {
  const { t } = useTranslation('operation');
  const { date } = useFormat();
  const range = `${date(window.from, 'MMM d')} – ${date(addDays(window.from, window.days - 1), 'PP')}`;

  const names: Record<Scale, string> = {
    days: t('timeline-days', 'Days'),
    weeks: t('timeline-weeks', 'Weeks'),
    months: t('timeline-months', 'Months'),
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b px-3 py-1.5">
      <Button size="sm" variant="secondary" onClick={onToday}>
        {t('today', 'Today')}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('earlier', 'Earlier')}
        onClick={() => onStep(-1)}
      >
        <IconChevronLeft />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('later', 'Later')}
        onClick={() => onStep(1)}
      >
        <IconChevronRight />
      </Button>
      <span className="truncate px-1 text-sm font-medium" aria-live="polite">
        {range}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <fieldset className="flex gap-0.5">
          <legend className="sr-only">{t('timeline-scale', 'Scale')}</legend>
          {SCALES.map((scale) => (
            <Button
              key={scale}
              size="sm"
              variant={scale === window.scale ? 'secondary' : 'ghost'}
              aria-pressed={scale === window.scale}
              onClick={() => onScale(scale)}
            >
              {names[scale]}
            </Button>
          ))}
        </fieldset>
        {grouping.options.length > 1 && <GroupMenu {...grouping} />}
      </div>
    </div>
  );
};
