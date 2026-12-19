import { IconBriefcase, IconCalendar } from '@tabler/icons-react';
import { useFormat, useOpenRecord } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ProjectStatusIcon } from '~/components/projectIcons.tsx';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { RecordDetail, RecordRow } from '~/components/RecordRows.tsx';
import type { Member } from '~/lib/members.ts';
import { isProjectClosed, PROJECT_STATUS_LABELS } from '~/lib/projectStatus.ts';
import type { Project } from '~/lib/types.ts';
import { PROJECT_TYPE } from './record/projectRecord.ts';

/**
 * A project in a panel tab's list: its name, then its status, lead and target date; a done or
 * cancelled project is faded, without its date. A click opens it on top. `lead` comes from the list's `useMembers`. `action` is a button beside it.
 */
export const ProjectRecordRow = ({
  project,
  lead,
  action,
}: {
  project: Pick<Project, 'id' | 'name' | 'status' | 'leadId' | 'targetDate'>;
  lead: Member | undefined;
  action?: ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { open } = useOpenRecord();
  const closed = isProjectClosed(project.status);

  return (
    <RecordRow
      onOpen={() => open({ contentType: PROJECT_TYPE, contentId: project.id })}
      icon={<IconBriefcase />}
      name={project.name}
      closed={closed}
      details={
        <>
          <RecordDetail icon={<ProjectStatusIcon status={project.status} className="size-3.5" />}>
            {t(...PROJECT_STATUS_LABELS[project.status])}
          </RecordDetail>
          <MemberLabel id={project.leadId} member={lead} />
          {project.targetDate && !closed && (
            <RecordDetail icon={<IconCalendar aria-hidden className="size-3.5" />}>
              {t('due-on', 'Due {{date}}', { date: format.date(project.targetDate, 'MMM d') })}
            </RecordDetail>
          )}
        </>
      }
      action={action}
    />
  );
};
