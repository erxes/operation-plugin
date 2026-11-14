import { IconChecklist } from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { PLUGIN } from './orpc.ts';

/** What core-ui reads from `./config`: the app tab and the page module under `/operation/*`. */
export const CONFIG: IUIConfig = {
  name: PLUGIN,
  path: PLUGIN,
  icon: IconChecklist,
  modules: [{ name: PLUGIN, path: PLUGIN, icon: IconChecklist }],
};
