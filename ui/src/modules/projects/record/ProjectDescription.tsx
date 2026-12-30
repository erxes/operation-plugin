import { PanelDescriptionField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { FoldedDescription } from '~/components/FoldedDescription.tsx';
import { useMe } from '~/lib/me.ts';
import type { Project } from '~/lib/types.ts';
import { useProjectSave } from './projectRecord.ts';

/** The project's description, saved when you leave it; `folded` in the panel, above the fields. */
export const ProjectDescription = ({
  project,
  folded = false,
}: {
  project: Project;
  folded?: boolean;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const Field = folded ? FoldedDescription : PanelDescriptionField;
  const { save } = useProjectSave(project.id);

  return (
    <Field
      label={t('description', 'Description')}
      value={project.description ?? ''}
      scope={`operation-project.${project.id}.description`}
      readonly={!me.can('project.update')}
      onSave={(description) => save({ description })}
    />
  );
};
