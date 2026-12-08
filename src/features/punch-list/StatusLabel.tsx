import type { PunchItemStatus } from './punchItems';

export function StatusLabel({ status }: {status: PunchItemStatus}) {
  return <span className="status-label" data-status={status}>{status}</span>;
}
