import { IconComponent } from 'erxes-ui';
import type { ComponentType } from 'react';

const teamIcons = new Map<string, ComponentType<{ className?: string }>>();

/** A team's icon, by name, as a crumb's icon: one component per name, so it keeps its identity. */
export const teamIcon = (name: string | undefined) => {
  if (!name) {
    return undefined;
  }

  const known = teamIcons.get(name);

  if (known) {
    return known;
  }

  const TeamIcon = ({ className }: { className?: string }) => (
    <IconComponent name={name} className={className} />
  );

  teamIcons.set(name, TeamIcon);

  return TeamIcon;
};
