import { IconCheck, IconLink, IconSearch } from '@tabler/icons-react';
import { Button, InputGroup, Skeleton, Spinner, useConfirm } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectTarget } from './connectRecord.ts';
import { contactField } from './connectRecord.ts';
import { useContactName } from './useContactName.ts';

/** A task or project the panel offers: what it shows, and the contact it has now in this field. */
export type ConnectCandidate = {
  id: string;
  name: string;
  icon: ReactNode;
  /** Its team or teams. */
  detail: string;
  linkedTo: string | null;
};

type Props = {
  target: ConnectTarget;
  candidates: ConnectCandidate[];
  loading: boolean;
  error: Error | null;
  search: string;
  onSearch: (search: string) => void;
  /** Opens the record on top, to look before connecting. */
  onOpen: (id: string) => void;
  /** Saves the link, then calls `onDone`. */
  onConnect: (id: string, onDone: () => void) => void;
  /** The record a connect is saving. */
  connecting: string | undefined;
  onClose: () => void;
  searchLabel: string;
  /** "No tasks to connect" and the like. */
  empty: string;
  /** Above the search: what the panel does. */
  hint: string;
};

/** Where a connected record stands: a check and "Connected", in place of the button. */
const ConnectedMark = () => {
  const { t } = useTranslation('operation');

  return (
    <span className="flex flex-none items-center gap-1 px-2 text-xs text-muted-foreground">
      <IconCheck aria-hidden="true" className="size-3.5" />
      {t('connected', 'Connected')}
    </span>
  );
};

/**
 * One record: a click opens it; Connect links it, asking first when it moves from another
 * contact. Once connected it shows "Connected" instead.
 */
const CandidateRow = ({
  candidate,
  target,
  here,
  onOpen,
  onConnect,
  connecting,
  connected,
}: {
  candidate: ConnectCandidate;
  target: ConnectTarget;
  here: string | undefined;
  onOpen: (id: string) => void;
  onConnect: (candidate: ConnectCandidate) => void;
  connecting: string | undefined;
  connected: boolean;
}) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const elsewhere = useContactName(contactField(target.contentType), candidate.linkedTo);
  // While core answers, "…"; a contact core no longer has reads "another contact".
  const linkedName = elsewhere ?? '…';
  const from = elsewhere || t('another-contact', 'another contact');

  const linkedLine = (detail: string, name: string) =>
    detail
      ? t('detail-linked-to', '{{detail}} · Linked to {{name}}', { detail, name })
      : t('linked-to', 'Linked to {{name}}', { name });

  const connect = () => {
    if (!candidate.linkedTo) {
      onConnect(candidate);

      return;
    }

    const message = t('move-record', '{{name}} is linked to {{from}}. Move it to {{to}}?', {
      name: candidate.name,
      from,
      to: here || t('this-contact', 'this contact'),
    });

    void confirm({ message, options: { okLabel: t('move', 'Move') } }).then(() =>
      onConnect(candidate),
    );
  };

  return (
    <li className="flex items-center gap-2 rounded-sm pr-2 hover:bg-accent">
      <button
        type="button"
        aria-label={candidate.name}
        onClick={() => onOpen(candidate.id)}
        className="flex min-w-0 flex-1 flex-col gap-0.5 px-2 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          {candidate.icon}
          <span className="truncate font-medium">{candidate.name}</span>
        </span>
        <span className="truncate pl-5.5 text-xs text-muted-foreground">
          {candidate.linkedTo && !connected
            ? linkedLine(candidate.detail, linkedName || from)
            : candidate.detail}
        </span>
      </button>
      {connected ? (
        <ConnectedMark />
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="flex-none"
          aria-label={t('connect-name', 'Connect {{name}}', { name: candidate.name })}
          disabled={connecting !== undefined}
          onClick={connect}
        >
          {connecting === candidate.id ? <Spinner /> : <IconLink />}
          {t('connect', 'Connect')}
        </Button>
      )}
    </li>
  );
};

/**
 * The Connect panel in core's side panel: a search, then the records with Connect on each. A
 * record linked to another contact says which, and moves here only once the member confirms.
 * What the member connects moves to Connected at the bottom, whatever the search.
 */
export const ConnectPanel = ({
  target,
  candidates,
  loading,
  error,
  search,
  onSearch,
  onOpen,
  onConnect,
  connecting,
  onClose,
  searchLabel,
  empty,
  hint,
}: Props) => {
  const { t } = useTranslation('operation');
  const here = useContactName(contactField(target.contentType), target.contentId);
  const [connected, setConnected] = useState<ConnectCandidate[]>([]);
  const open = candidates.filter((each) => !connected.some((done) => done.id === each.id));

  const connect = (candidate: ConnectCandidate) =>
    onConnect(candidate.id, () => setConnected((done) => [...done, candidate]));

  const row = (candidate: ConnectCandidate, isConnected: boolean) => (
    <CandidateRow
      key={candidate.id}
      candidate={candidate}
      target={target}
      here={here}
      onOpen={onOpen}
      onConnect={connect}
      connecting={connecting}
      connected={isConnected}
    />
  );

  const list = () => {
    if (loading) return <Skeleton className="mx-2 h-10" />;

    if (error) return <p className="px-2 py-4 text-sm text-muted-foreground">{error.message}</p>;

    if (!open.length)
      return <p className="px-2 py-8 text-center text-sm text-muted-foreground">{empty}</p>;

    return <ul className="flex flex-col">{open.map((candidate) => row(candidate, false))}</ul>;
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b p-3">
        <p className="text-xs text-muted-foreground">{hint}</p>
        <InputGroup>
          <InputGroup.Addon align="start">
            <IconSearch aria-hidden="true" />
          </InputGroup.Addon>
          <InputGroup.Input
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
          />
        </InputGroup>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {list()}
        {connected.length > 0 && (
          <section aria-label={t('connected', 'Connected')} className="mt-2 border-t pt-2">
            <h3 className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-muted-foreground">
              {t('connected', 'Connected')}
              <span className="tabular-nums">{connected.length}</span>
            </h3>
            <ul className="flex flex-col">{connected.map((candidate) => row(candidate, true))}</ul>
          </section>
        )}
      </div>
      <div className="flex justify-end border-t p-3">
        <Button variant="outline" onClick={onClose}>
          {t('done', 'Done')}
        </Button>
      </div>
    </div>
  );
};
