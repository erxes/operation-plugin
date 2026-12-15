import {
  type Icon,
  IconBrandDiscord,
  IconBrandGithub,
  IconReceipt,
  IconSettings,
  IconTag,
  IconUsersGroup,
} from '@tabler/icons-react';
import { paths } from '~/layout/paths.ts';

/**
 * Operation's settings pages: core links them from its settings sidebar, under Operation
 * (`CONFIG.settings`), and the plugin's settings sidebar lists them. `key` is the label's i18n key;
 * the plugin's sidebar hides a page with a `permission` the member lacks (`me.can`).
 */
export const SETTINGS_PAGES: {
  path: string;
  key: string;
  label: string;
  icon: Icon;
  permission?: string;
}[] = [
  { path: paths.settingsTeams, key: 'teams', label: 'Teams', icon: IconUsersGroup },
  { path: paths.settingsTags, key: 'tags', label: 'Tags', icon: IconTag },
  { path: paths.settingsGitHub, key: 'github', label: 'GitHub', icon: IconBrandGithub },
  // Every member links their own Discord account here; the servers show to those who manage it.
  { path: paths.settingsDiscord, key: 'discord', label: 'Discord', icon: IconBrandDiscord },
  { path: paths.settingsReceipts, key: 'receipts', label: 'Receipts', icon: IconReceipt },
  { path: paths.settingsGeneral, key: 'general', label: 'General', icon: IconSettings },
];
