import {
  IconBrandGithub,
  IconReceipt,
  IconSettings,
  IconTag,
  IconUsersGroup,
} from '@tabler/icons-react';
import { paths } from '~/layout/paths.ts';

/**
 * Operation's settings pages: core links them from its settings sidebar, under Operation
 * (`CONFIG.settings`), and the plugin's settings sidebar lists them. `key` is the label's i18n key.
 */
export const SETTINGS_PAGES = [
  { path: paths.settingsTeams, key: 'teams', label: 'Teams', icon: IconUsersGroup },
  { path: paths.settingsTags, key: 'tags', label: 'Tags', icon: IconTag },
  { path: paths.settingsGitHub, key: 'github', label: 'GitHub', icon: IconBrandGithub },
  { path: paths.settingsReceipts, key: 'receipts', label: 'Receipts', icon: IconReceipt },
  { path: paths.settingsGeneral, key: 'general', label: 'General', icon: IconSettings },
];
