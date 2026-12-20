import { type TRecordSlotProps, useRecordPanel } from 'erxes-ui';
import { useEffect } from 'react';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';

/** A request opened by id is its task: the panel shows that instead. */
export const RequestDetail = ({ contentId }: TRecordSlotProps) => {
  const panel = useRecordPanel();

  useEffect(() => {
    panel?.replace({ contentType: TASK_TYPE, contentId });
  }, [panel, contentId]);

  return null;
};
