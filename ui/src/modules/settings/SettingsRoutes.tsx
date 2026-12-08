import { IconChevronLeft } from '@tabler/icons-react';
import { AppLayout, NavigationMenuLinkItem, Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { DiscordSettingsPage } from '@/discord/DiscordSettingsPage.tsx';
import { GitHubSettingsPage } from '@/github/GitHubSettingsPage.tsx';
import { GeneralSettingsPage } from './GeneralSettingsPage.tsx';
import { NewTeamPage } from './NewTeamPage.tsx';
import { ReceiptsSettingsPage } from './ReceiptsSettingsPage.tsx';
import { SETTINGS_PAGES } from './settingsPages.ts';
import { TagsSettingsPage } from './TagsSettingsPage.tsx';
import { TeamSettingsPage } from './TeamSettingsPage.tsx';
import { TeamsSettingsPage } from './TeamsSettingsPage.tsx';
import { TemplatePage } from './TemplatePage.tsx';

/** As core's own apps keep settings: their own sidebar, with the way back on top. */
const SettingsSidebar = () => {
  const { t } = useTranslation('operation');
  const me = useMe();

  return (
    <>
      <Sidebar.Header>
        <Sidebar.Menu>
          <Sidebar.MenuItem>
            <Sidebar.MenuButton render={<Link to={paths.myTasks} />}>
              <IconChevronLeft />
              <span>{t('exit-settings', 'Exit settings')}</span>
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        </Sidebar.Menu>
      </Sidebar.Header>
      <Sidebar.Content>
        <Sidebar.Group>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {SETTINGS_PAGES.filter((page) => !page.permission || me.can(page.permission)).map(
                (page) => (
                  <NavigationMenuLinkItem
                    key={page.path}
                    to={page.path}
                    name={t(page.key, page.label)}
                    icon={page.icon}
                  />
                ),
              )}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      </Sidebar.Content>
    </>
  );
};

export const SettingsRoutes = () => {
  const { t } = useTranslation('operation');

  return (
    <AppLayout
      id="operation-settings"
      title={t('operation-settings', 'Operation settings')}
      sidebar={<SettingsSidebar />}
    >
      <Routes>
        <Route path="teams" element={<TeamsSettingsPage />} />
        <Route path="teams/new" element={<NewTeamPage />} />
        <Route path="teams/:teamId/:tab?" element={<TeamSettingsPage />} />
        <Route path="teams/:teamId/templates/:templateId" element={<TemplatePage />} />
        <Route path="tags" element={<TagsSettingsPage />} />
        <Route path="github" element={<GitHubSettingsPage />} />
        <Route path="discord" element={<DiscordSettingsPage />} />
        <Route path="receipts" element={<ReceiptsSettingsPage />} />
        <Route path="general" element={<GeneralSettingsPage />} />
        <Route path="*" element={<Navigate to={paths.settingsTeams} replace />} />
      </Routes>
    </AppLayout>
  );
};
