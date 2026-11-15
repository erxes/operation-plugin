import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { memberName, useMember } from '../lib/members.ts';

/** Who made a record and when, and when it last changed, under its properties. */
export const RecordMeta = ({
  createdBy,
  createdAt,
  updatedAt,
}: {
  createdBy: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const author = useMember(createdBy);

  return (
    <dl className="flex flex-col gap-1 border-t pt-3 text-xs text-muted-foreground">
      <div className="flex gap-1">
        <dt>{t('created', 'Created')}</dt>
        <dd>
          {author
            ? t('created-by-at', 'by {{name}}, {{date}}', {
                name: memberName(author),
                date: format.dateTime(createdAt),
              })
            : format.dateTime(createdAt)}
        </dd>
      </div>
      <div className="flex gap-1">
        <dt>{t('updated', 'Updated')}</dt>
        <dd>{format.dateTime(updatedAt)}</dd>
      </div>
    </dl>
  );
};
