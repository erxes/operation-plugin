import { useOpenRecord } from 'erxes-ui';
import type { MouseEvent } from 'react';
import { TASK_TYPE } from './record/taskRecord.ts';

/** Opens a task in core's side panel, the list staying under it. */
export const useOpenTask = () => {
  const { open } = useOpenRecord();

  return (id: string) => open({ contentType: TASK_TYPE, contentId: id });
};

/** A left click with no modifier key; any other click keeps the link's own behaviour. */
export const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
