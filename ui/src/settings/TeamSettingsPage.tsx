import { IconTrash, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  IconPicker,
  Input,
  Label,
  PageContainer,
  PageHeader,
  Select,
  Switch,
  Textarea,
  useConfirm,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, Loading } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { ESTIMATE_TYPES, type Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { StatusesSection } from './StatusesSection.tsx';
import { TeamMembersSection } from './TeamMembersSection.tsx';
import { TemplatesSection } from './TemplatesSection.tsx';

const ESTIMATES: [value: number, key: string, english: string][] = [
  [ESTIMATE_TYPES.notInUse, 'estimate-off', 'Not in use'],
  [ESTIMATE_TYPES.linear, 'estimate-linear', 'Linear (1, 2, 3, 4, 5)'],
  [ESTIMATE_TYPES.fibonacci, 'estimate-fibonacci', 'Fibonacci (1, 2, 3, 5, 8)'],
  [ESTIMATE_TYPES.exponential, 'estimate-exponential', 'Exponential (1, 2, 4, 8, 16)'],
];

const TABS = ['general', 'members', 'statuses', 'templates'] as const;

type Tab = (typeof TABS)[number];

const SwitchRow = ({
  id,
  label,
  hint,
  ...props
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) => (
  <div className="flex items-start justify-between gap-4 text-sm">
    <div>
      <Label htmlFor={id} className="block font-medium">
        {label}
      </Label>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
    <Switch id={id} aria-describedby={`${id}-hint`} {...props} />
  </div>
);

const General = ({ team }: { team: Team & { memberIds: string[] } }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const me = useMe();
  const [name, setName] = useState(team.name);
  const [description, setDescription] = useState(team.description);
  const canEdit = me.can('team.update');
  const update = useMutation(
    orpc.teams.update.mutationOptions(useMutationHandlers([orpc.teams.key()])),
  );
  const remove = useMutation(
    orpc.teams.remove.mutationOptions(
      useMutationHandlers(
        [orpc.teams.key(), orpc.tasks.key(), orpc.projects.key()],
        () => void navigate(paths.settingsTeams),
      ),
    ),
  );

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim())
            update.mutate({ id: team.id, name: name.trim(), description: description.trim() });
        }}
      >
        <div className="flex items-end gap-2">
          <IconPicker
            aria-label={t('icon', 'Icon')}
            disabled={!canEdit}
            value={team.icon}
            onValueChange={(icon) => icon && update.mutate({ id: team.id, icon })}
          />
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="team-settings-name">{t('name', 'Name')}</Label>
            <Input
              id="team-settings-name"
              required
              disabled={!canEdit}
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="team-settings-description">{t('description', 'Description')}</Label>
          <Textarea
            id="team-settings-description"
            rows={3}
            disabled={!canEdit}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        {canEdit && (
          <Button
            type="submit"
            className="self-start"
            disabled={
              update.isPending ||
              !name.trim() ||
              (name.trim() === team.name && description.trim() === team.description)
            }
          >
            {t('save', 'Save')}
          </Button>
        )}
      </form>
      <section className="flex flex-col gap-4 rounded-lg border p-4">
        <h2 className="text-sm font-semibold">{t('workflow', 'Workflow')}</h2>
        <div className="flex flex-col gap-2">
          <Label htmlFor="team-estimates">{t('estimates', 'Estimates')}</Label>
          <Select
            disabled={!canEdit}
            value={String(team.estimateType)}
            onValueChange={(value) => {
              const estimateType = Number(value);

              if (estimateType !== ESTIMATE_TYPES.notInUse || team.estimateType === estimateType) {
                update.mutate({ id: team.id, estimateType });

                return;
              }

              void confirm({
                message: t(
                  'estimates-off-confirm',
                  'Turn estimates off? The estimates on this team’s tasks are cleared.',
                ),
              }).then(() => update.mutate({ id: team.id, estimateType }));
            }}
          >
            <Select.Trigger id="team-estimates" className="h-8 w-full max-w-md">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {ESTIMATES.map(([value, key, english]) => (
                <Select.Item key={value} value={String(value)}>
                  {t(key, english)}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <SwitchRow
          id="team-cycles"
          label={t('cycles', 'Cycles')}
          hint={t(
            'cycles-setting-hint',
            'Plan work in fixed stretches; open tasks roll over to the next.',
          )}
          disabled={!canEdit}
          checked={team.cycleEnabled}
          onCheckedChange={(cycleEnabled) => update.mutate({ id: team.id, cycleEnabled })}
        />
        <SwitchRow
          id="team-triage"
          label={t('triage', 'Triage')}
          hint={t(
            'triage-setting-hint',
            'Take requests that the team reviews before they become tasks.',
          )}
          disabled={!canEdit}
          checked={team.triageEnabled}
          onCheckedChange={(triageEnabled) => update.mutate({ id: team.id, triageEnabled })}
        />
      </section>
      {me.can('team.remove') && (
        <section className="flex flex-col items-start gap-2 rounded-lg border border-destructive/40 p-4">
          <h2 className="text-sm font-semibold">{t('delete-team', 'Delete team')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'delete-team-hint',
              'Deletes its tasks, cycles, triage and templates, and projects of this team only. Projects shared with other teams stay with them.',
            )}
          </p>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              void confirm({
                message: t(
                  'delete-team-confirm',
                  'Delete {{name}} and all its work? This cannot be undone.',
                  {
                    name: team.name,
                  },
                ),
              }).then(() => remove.mutate({ id: team.id }))
            }
          >
            <IconTrash />
            {t('delete-team', 'Delete team')}
          </Button>
        </section>
      )}
    </div>
  );
};

export const TeamSettingsPage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '', tab: tabParam } = useParams();
  const tab: Tab = TABS.find((candidate) => candidate === tabParam) ?? 'general';
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));
  const labels: Record<Tab, string> = {
    general: t('general', 'General'),
    members: t('members', 'Members'),
    statuses: t('statuses', 'Statuses'),
    templates: t('templates', 'Templates'),
  };

  useLive(['teams', `statuses.${teamId}`], [orpc.teams.key(), orpc.statuses.key()]);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <Breadcrumb>
            <Breadcrumb.List className="gap-1">
              <Breadcrumb.Item>
                <Button variant="ghost" asChild>
                  <Link to={paths.settingsTeams}>
                    <IconUsersGroup />
                    {t('teams', 'Teams')}
                  </Link>
                </Button>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
              <Breadcrumb.Page className="max-w-64 truncate text-sm">
                {team.data?.name}
              </Breadcrumb.Page>
            </Breadcrumb.List>
          </Breadcrumb>
        </PageHeader.Start>
      </PageHeader>
      {team.error ? (
        <ErrorState error={team.error} retry={() => void team.refetch()} />
      ) : !team.data ? (
        <Loading />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
            <nav
              aria-label={t('team-sections', 'Team sections')}
              className="flex flex-wrap gap-1 border-b pb-2"
            >
              {TABS.map((section) => (
                <Button
                  key={section}
                  asChild
                  size="sm"
                  variant={tab === section ? 'secondary' : 'ghost'}
                >
                  <Link
                    to={`${paths.settingsTeam(teamId)}/${section}`}
                    aria-current={tab === section ? 'page' : undefined}
                  >
                    {labels[section]}
                  </Link>
                </Button>
              ))}
            </nav>
            {tab === 'general' && <General key={team.data.updatedAt.toString()} team={team.data} />}
            {tab === 'members' && <TeamMembersSection team={team.data} />}
            {tab === 'statuses' && <StatusesSection teamId={teamId} />}
            {tab === 'templates' && <TemplatesSection teamId={teamId} />}
          </div>
        </div>
      )}
    </PageContainer>
  );
};
