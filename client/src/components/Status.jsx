import { STATUS_LABEL } from "../lib/format.js";

export function StatusDot({ status }) {
  return <span className="dot" data-status={status} aria-hidden="true" />;
}

export function StatusPill({ status }) {
  return (
    <span className="pill" data-status={status}>
      <span className="dot" data-status={status} />
      {STATUS_LABEL[status] || status}
    </span>
  );
}
