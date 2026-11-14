import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Input, Label } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { DateField } from '../components/DateField.tsx';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

const today = () => {
  const date = new Date();

  date.setHours(0, 0, 0, 0);

  return date;
};

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/** Start and end, side by side when there is room. */
const CycleDates = ({
  startDate,
  endDate,
  onStartChange,
  onEndChange,
}: {
  startDate: Date | null;
  endDate: Date | null;
  onStartChange: (date: Date | null) => void;
  onEndChange: (date: Date | null) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('starts', 'Starts')}</span>
        <DateField
          variant="outline"
          value={startDate}
          onChange={onStartChange}
          placeholder={t('start-date', 'Start date')}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('ends', 'Ends')}</span>
        <DateField
          variant="outline"
          value={endDate}
          onChange={onEndChange}
          placeholder={t('end-date', 'End date')}
        />
      </div>
    </div>
  );
};

export const CycleCreateDialog = ({
  teamId,
  open,
  onOpenChange,
}: {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(today);
  const [endDate, setEndDate] = useState<Date | null>(() => addDays(today(), 13));

  const create = useMutation(
    orpc.cycles.create.mutationOptions(useMutationHandlers([orpc.cycles.key()])),
  );

  const valid = startDate && endDate && startDate <= endDate;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-cycle', 'New cycle')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'new-cycle-hint',
              'A cycle is a fixed stretch of work. Open tasks move to the next one when it ends.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (!startDate || !endDate || !valid) return;
            create.mutate(
              { teamId, name: name.trim() || undefined, startDate, endDate },
              {
                onSuccess: (cycle) => {
                  onOpenChange(false);
                  void navigate(paths.cycle(teamId, cycle.id));
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="cycle-name">{t('name-optional', 'Name (optional)')}</Label>
            <Input
              id="cycle-name"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('cycle-name-hint', 'Numbered when left blank')}
            />
          </div>
          <CycleDates
            startDate={startDate}
            endDate={endDate}
            onStartChange={setStartDate}
            onEndChange={setEndDate}
          />
          {startDate && endDate && !valid && (
            <p className="text-sm text-destructive" role="alert">
              {t('cycle-dates-invalid', 'The cycle must end on or after the day it starts.')}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!valid || create.isPending}>
              {t('create-cycle', 'Create cycle')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
