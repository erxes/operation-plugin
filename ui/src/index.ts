// The remote has no page of its own: core-ui loads ./config and ./operation.
// Module Federation needs an async boundary before shared modules load.
void import('./config.tsx');
