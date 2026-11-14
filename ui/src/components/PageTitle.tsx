import { Breadcrumb, buttonVariants } from 'erxes-ui';
import { type ComponentType, Fragment } from 'react';
import { Link } from 'react-router-dom';

type Crumb = { label: string; to: string; icon?: ComponentType };

/** A list page's title as core draws it (web's AppBreadcrumb): crumbs as ghost links. */
export const PageTitle = ({ items }: { items: Crumb[] }) => (
  <Breadcrumb>
    <Breadcrumb.List>
      {items.map(({ label, to, icon: Icon }, index) => {
        const link = (
          <Link to={to} className={buttonVariants({ variant: 'ghost' })}>
            {Icon && <Icon />}
            <span className="truncate">{label}</span>
          </Link>
        );

        return (
          <Fragment key={to}>
            {index > 0 && <Breadcrumb.Separator />}
            <Breadcrumb.Item>
              {index === items.length - 1 ? <Breadcrumb.Page>{link}</Breadcrumb.Page> : link}
            </Breadcrumb.Item>
          </Fragment>
        );
      })}
    </Breadcrumb.List>
  </Breadcrumb>
);
