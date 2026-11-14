import { IconChevronLeft, IconSettings, IconTag, IconUsersGroup } from '@tabler/icons-react';
import { AppLayout, NavigationMenuLinkItem, Sidebar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { GeneralSettingsPage } from './GeneralSettingsPage.tsx';
import { TagsSettingsPage } from './TagsSettingsPage.tsx';
import { TeamSettingsPage } from './TeamSettingsPage.tsx';
import { TeamsSettingsPage } from './TeamsSettingsPage.tsx';

/** As core's own apps keep settings: their own sidebar, with the way back on top. */
const SettingsSidebar = () => {
  const { t } = useTranslation('operation');

  const items = [
    { path: 'teams', name: t('teams', 'Teams'), icon: IconUsersGroup },
    { path: 'tags', name: t('tags', 'Tags'), icon: IconTag },
    { path: 'general', name: t('general', 'General'), icon: IconSettings },
  ];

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
              {items.map((item) => (
                <NavigationMenuLinkItem
                  key={item.path}
                  pathPrefix="operation/settings"
                  path={item.path}
                  name={item.name}
                  icon={item.icon}
                />
              ))}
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
        <Route path="teams/:teamId/:tab?" element={<TeamSettingsPage />} />
        <Route path="tags" element={<TagsSettingsPage />} />
        <Route path="general" element={<GeneralSettingsPage />} />
        <Route path="*" element={<Navigate to={paths.settingsTeams} replace />} />
      </Routes>
    </AppLayout>
  );
};
