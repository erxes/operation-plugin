import { IconDots } from '@tabler/icons-react';
import { Button, Command, Popover } from 'erxes-ui';
import { type ReactNode, useState } from 'react';

/**
 * A record header's menu, drawn as core's contact menu: a command list under the dots. Its items
 * get `run`, which closes the menu before the action.
 */
export const RecordMenu = ({
  label,
  children,
}: {
  label: string;
  children: (run: (action: () => void) => () => void) => ReactNode;
}) => {
  const [open, setOpen] = useState(false);

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button variant="ghost" size="icon" className="size-7" aria-label={label} title={label} />
        }
      >
        <IconDots className="size-4" />
      </Popover.Trigger>
      <Popover.Content
        variant="flush"
        className="min-w-70"
        align="end"
        side="bottom"
        sideOffset={8}
      >
        <Command>
          <Command.List>
            <Command.Group>{children(run)}</Command.Group>
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover>
  );
};
