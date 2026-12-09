import { useEffect, useRef, useState } from "react";
import { DotsIcon } from "./Icons.jsx";

export default function Menu({ label = "More actions", children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }}
      >
        <DotsIcon />
      </button>
      {open && (
        <div className="menu" role="menu" onClick={(e) => { e.stopPropagation(); setOpen(false); }}>
          {children}
        </div>
      )}
    </div>
  );
}
