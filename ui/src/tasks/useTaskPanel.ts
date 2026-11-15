import { useQueryState } from 'nuqs';
import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useWide } from '../lib/useWide.ts';

export type TaskPanelControls = { show: (id: string) => void; close: () => void };

/**
 * The task open in the panel beside the page (`?task=<id>`). The URL keeps it,
 * so the link can be shared and Back closes it.
 */
export const useTaskPanel = () => {
  const [taskId, setTaskId] = useQueryState('task', { history: 'push' });

  return {
    taskId,
    show: (id: string) => void setTaskId(id),
    close: () => void setTaskId(null),
  } satisfies TaskPanelControls & { taskId: string | null };
};

/** Opens a task beside the list; on a phone, where there's no room, on its own page. */
export const useOpenTask = () => {
  const wide = useWide();
  const navigate = useNavigate();
  const panel = useTaskPanel();

  return (id: string) => (wide ? panel.show(id) : void navigate(paths.task(id)));
};

/** A left click with no modifier key; any other click keeps the link's own behaviour. */
export const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
