import type { TRecordSlotProps } from 'erxes-ui';
import { NoTarget } from './ConnectNew.tsx';

/** A Connect panel is never saved, so it has no title of its own: core's header shows "Connect task". */
export const ConnectTitle = (_props: TRecordSlotProps) => null;

/** A saved Connect panel doesn't exist; a link to one says where Connect lives. */
export const ConnectDetail = (_props: TRecordSlotProps) => <NoTarget />;
