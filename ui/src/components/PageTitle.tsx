import { Breadcrumb, buttonVariants, IconComponent, Skeleton } from 'erxes-ui';
import { type ComponentType, Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Crumb = {
  label: string;
  to: string;
  icon?: ComponentType;
  /** A team's icon, by name. */
  iconName?: string;
};

/**
 * A list page's title as core draws it (web's AppBreadcrumb): crumbs as ghost
 * links, then `children` (such as a switch between two lists).
 */
export const PageTitle = ({ items, children }: { items: Crumb[]; children?: ReactNode }) => (
  <Breadcrumb>
    <Breadcrumb.List>
      {items.map(({ label, to, icon: Icon, iconName }, index) => {
        // A name still loading (a team's) shows as a placeholder, not an empty link.
        const link = !label ? (
          <Skeleton className="h-4 w-24" />
        ) : (
          <Link to={to} className={buttonVariants({ variant: 'ghost' })}>
            {Icon && <Icon />}
            {iconName && <IconComponent name={iconName} />}
            <span className="truncate">{label}</span>
          </Link>
        );

        return (
          <Fragment key={`${to}:${label}`}>
            {index > 0 && <Breadcrumb.Separator />}
            <Breadcrumb.Item>
              {index === items.length - 1 && !children ? (
                <Breadcrumb.Page>{link}</Breadcrumb.Page>
              ) : (
                link
              )}
            </Breadcrumb.Item>
          </Fragment>
        );
      })}
      {children && (
        <>
          <Breadcrumb.Separator />
          <Breadcrumb.Item>{children}</Breadcrumb.Item>
        </>
      )}
    </Breadcrumb.List>
  </Breadcrumb>
);
