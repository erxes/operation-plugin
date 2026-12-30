import { PanelDescriptionField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMe } from '~/lib/me.ts';
import type { Project } from '~/lib/types.ts';
import { useProjectSave } from './projectRecord.ts';

/** The project's description, saved when you leave it; about four lines of it in the panel. */
export const ProjectDescription = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { save } = useProjectSave(project.id);

  return (
    <PanelDescriptionField
      label={t('description', 'Description')}
      value={project.description ?? ''}
      scope={`operation-project.${project.id}.description`}
      readonly={!me.can('project.update')}
      onSave={(description) => save({ description })}
    />
  );
};
