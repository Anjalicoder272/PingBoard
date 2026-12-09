import { useCallback, useState } from "react";
import { createPortal } from "react-dom";

/** Lightweight cursor tooltip: const { show, hide, node } = useTooltip(); */
export function useTooltip() {
  const [tip, setTip] = useState(null);
  const show = useCallback((e, content) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ x: r.left + r.width / 2, y: r.top, content });
  }, []);
  const showAt = useCallback((x, y, content) => setTip({ x, y, content }), []);
  const hide = useCallback(() => setTip(null), []);
  const node = tip
    ? createPortal(<div className="tip" style={{ left: tip.x, top: tip.y }}>{tip.content}</div>, document.body)
    : null;
  return { show, showAt, hide, node };
}
