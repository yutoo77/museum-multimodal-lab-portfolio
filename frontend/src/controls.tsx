// Copyright (C) 2026 yutoo77
// SPDX-License-Identifier: AGPL-3.0-only

import { forwardRef, useEffect, useId, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Page } from "./types";

type IconName = Page | "help" | "close" | "open" | "zoomIn" | "zoomOut" | "send" | "settings" | "more" | "image" | "audio" | "pdf" | "chevron" | "edit" | "back" | "add";

export function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    import: <><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></>,
    documents: <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />,
    ask: <path d="M20 11.6a7.8 7.8 0 0 1-7.8 7.7H5l1.4-3.4A7.8 7.8 0 1 1 20 11.6Z" />,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.7 9a2.5 2.5 0 1 1 4.4 1.6c-.6.7-2.1 1.6-2.1 2.7M12 17h.01" /></>,
    close: <path d="M5 5l14 14M19 5 5 19" />,
    open: <><path d="M12 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h5M10 12h10m0 0-4-4m4 4-4 4" /></>,
    zoomIn: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5M10.5 8v5M8 10.5h5" /></>,
    zoomOut: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5M8 10.5h5" /></>,
    send: <path d="M12 19V5m0 0-6 6m6-6 6 6" />,
    settings: <><path d="M4 7h7m4 0h5M4 17h3m4 0h9" /><circle cx="13" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    image: <><rect x="4" y="4" width="16" height="16" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m4 17 5-4 3 2 4-4 4 5" /></>,
    audio: <path d="M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4" />,
    pdf: <path d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 0v5h4M9 12h5m-5 4h5" />,
    chevron: <path d="m9 6 6 6-6 6" />,
    edit: <path d="m14.5 5.5 4 4M5 19l4-.8 10-10a2.8 2.8 0 0 0-4-4l-10 10L5 19Z" />,
    back: <path d="M19 12H5m0 0 6-6m-6 6 6 6" />,
    add: <path d="M12 5v14M5 12h14" />,
  };
  return <svg className="app-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; tooltip: string };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ icon, tooltip, className = "", onKeyDown, onBlur, ...props }, ref) {
  const tooltipId = useId();
  const [dismissed, setDismissed] = useState(false);
  return <span className="icon-action" data-dismissed={dismissed} onPointerEnter={() => setDismissed(false)}>
    <button type="button" {...props} ref={ref} className={`icon-button ${className}`} aria-label={tooltip} aria-describedby={tooltipId}
      onBlur={(event) => { setDismissed(false); onBlur?.(event); }}
      onKeyDown={(event) => { if (event.key === "Escape") setDismissed(true); onKeyDown?.(event); }}>
      <Icon name={icon} />
    </button>
    <span className="icon-tooltip" id={tooltipId} role="tooltip">{tooltip}</span>
  </span>;
});

export function Popover({ icon, label, className = "", children }: {
  icon: IconName;
  label: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => { setOpen(false); trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div className={`popover ${className}`} ref={root} onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && open) { event.stopPropagation(); event.preventDefault(); close(); }
  }}>
    <IconButton ref={trigger} icon={icon} tooltip={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} />
    <div id={id} className="popover-panel" role="group" aria-label={label} hidden={!open}>{open && children(close)}</div>
  </div>;
}
