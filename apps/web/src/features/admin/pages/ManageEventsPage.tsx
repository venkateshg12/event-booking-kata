import { PageTitle } from '@/components/common/PageTitle';

// Loaded lazily by the router, so guests never download admin code.
// Placeholder: the events table comes in W7.
export function Component() {
  return <PageTitle>Manage events</PageTitle>;
}
