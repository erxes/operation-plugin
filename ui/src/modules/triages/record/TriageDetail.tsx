import {
  IconBuilding,
  IconFlag,
  IconHash,
  IconTags,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import {
  PanelDescriptionField,
  PanelField,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  usePanelExpanded,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '~/components/ContactPicker.tsx';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { PriorityPicker, TagsPicker } from '~/components/pickers.tsx';
import { RecordMeta } from '~/components/RecordMeta.tsx';
import { ErrorState } from '~/components/States.tsx';
import { taskRef, textOrNull } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { useMember } from '~/lib/members.ts';
import type { Team, Triage, TriageChanges } from '~/lib/types.ts';
import { DiscordReporter } from '@/discord/DiscordReporter.tsx';
import { TriageGitHub } from '@/github/GitHubSection.tsx';
import { TriageReview, TriageReviewBar } from './TriageReview.tsx';
import { useTriage, useTriageSave } from './triageRecord.ts';

type RowsProps = {
  triage: Triage;
  team: Team;
  save: (changes: TriageChanges) => void;
  disabled: boolean;
};

/** A read-only value in a row, lined up with the editable ones. */
const Value = ({ children }: { children: React.ReactNode }) => (
  <span className="flex min-h-7 min-w-0 items-center truncate px-2">{children}</span>
);

/** Its number, who asked, the team it went to, priority and tags. */
const GeneralRows = ({ triage, team, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');
  const author = useMember(triage.createdBy);

  return (
    <PanelSection title={t('general', 'General')} nested>
      <PanelField label={t('id', 'ID')} icon={IconHash}>
        <Value>{taskRef(team.key, triage.number)}</Value>
      </PanelField>
      <PanelField label={t('requested-by-label', 'Requested by')} icon={IconUser}>
        <Value>
          <MemberLabel id={triage.createdBy} member={author} />
        </Value>
      </PanelField>
      <PanelField label={t('team', 'Team')} icon={IconUsersGroup}>
        <Value>{team.name}</Value>
      </PanelField>
      <PanelField label={t('priority', 'Priority')} icon={IconFlag}>
        <PriorityPicker
          variant="cell"
          disabled={disabled}
          value={triage.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PanelField>
      <PanelField label={t('tags', 'Tags')} icon={IconTags}>
        <TagsPicker
          variant="cell"
          disabled={disabled}
          values={triage.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The customer and company the request is for, each opening in core's panel. */
const ContactRows = ({ triage, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('contacts', 'Contacts')} nested>
      <PanelField label={t('customer', 'Customer')} icon={IconUsers} cell={false}>
        <ContactPicker
          kind="customer"
          disabled={disabled}
          value={triage.customerId}
          onChange={(customerId) => save({ customerId })}
        />
      </PanelField>
      <PanelField label={t('company', 'Company')} icon={IconBuilding} cell={false}>
        <ContactPicker
          kind="company"
          disabled={disabled}
          value={triage.companyId}
          onChange={(companyId) => save({ companyId })}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The request's description, saved when you leave it. */
const Description = ({ triage, save, disabled }: Omit<RowsProps, 'team'>) => {
  const { t } = useTranslation('operation');

  return (
    <PanelDescriptionField
      label={t('description', 'Description')}
      value={triage.description ?? ''}
      scope={`operation-triage.${triage.id}.description`}
      readonly={disabled}
      onSave={(description) => save({ description: textOrNull(description) })}
    />
  );
};

/** The Description tab, on the request's own page: the description with the page's width. */
export const TriageDescriptionTab = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { triage, error, retry } = useTriage(contentId);
  const { save } = useTriageSave(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!triage) return <Spinner />;

  return (
    <div className="p-3">
      <Description triage={triage} save={save} disabled={!me.can('triage.update')} />
    </div>
  );
};

/**
 * The Detail tab: a declined request's reason, then the request's fields as core draws a customer's. A
 * started Accept or Decline takes the tab's place until it is done or cancelled. On the request's
 * own page the description moves to its own tab.
 */
export const TriageDetail = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const expanded = usePanelExpanded();
  const { triage, team, error, retry } = useTriage(contentId);
  const { save } = useTriageSave(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!triage || !team) return <Spinner />;

  const rows = { triage, team, save, disabled: !me.can('triage.update') };

  return (
    <TriageReview triage={triage}>
      <div className="flex flex-col gap-4 p-3">
        <TriageReviewBar triage={triage} />
        <GeneralRows {...rows} />
        <TriageGitHub triageId={triage.id} />
        <DiscordReporter recordId={triage.id} />
        <ContactRows {...rows} />
        {!expanded && <Description {...rows} />}
        <RecordMeta
          createdBy={triage.createdBy}
          createdAt={triage.createdAt}
          updatedAt={triage.updatedAt}
        />
      </div>
    </TriageReview>
  );
};
