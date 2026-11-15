import { type ReactNode, Suspense } from 'react';
import { Navigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { lazyNamed } from '../lib/lazyNamed.ts';
import { useWide } from '../lib/useWide.ts';
import { useTaskPanel } from './useTaskPanel.ts';

const TaskPanel = lazyNamed(() => import('./TaskPanel.tsx'), 'TaskPanel');

/**
 * The page, with the task panel on its right while `?task=` names one. The
 * page stays mounted as the panel opens and closes. On a phone the task opens
 * on its own page instead.
 */
export const TaskPanelHost = ({ children }: { children: ReactNode }) => {
  const wide = useWide();
  const panel = useTaskPanel();

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      {panel.taskId &&
        (wide ? (
          <Suspense fallback={null}>
            <TaskPanel key={panel.taskId} taskId={panel.taskId} panel={panel} />
          </Suspense>
        ) : (
          <Navigate to={paths.task(panel.taskId)} replace />
        ))}
    </div>
  );
};
