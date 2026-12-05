'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MoreHorizontal } from 'lucide-react';

/**
 * Small dropdown. items: [{ label, href?, onClick?, disabled? }]
 */
export default function Menu({ label = 'More', items, footer = null, icon: Icon = MoreHorizontal, buttonClass = 'btn btn-ghost', className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const itemClass = 'flex w-full items-center px-3 h-9 text-[14px] text-left hover:bg-surface-elevated focus-visible:bg-surface-elevated focus-visible:outline-none disabled:opacity-50';

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={buttonClass}
      >
        {Icon && <Icon size={16} aria-hidden="true" />} {label}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-1 z-30 min-w-[200px] py-1 rounded-lg bg-surface shadow-lg">
          {items.map((item) => item.href ? (
            <Link key={item.label} href={item.href} role="menuitem" className={`${itemClass} text-primary`} onClick={() => setOpen(false)}>
              {item.label}
            </Link>
          ) : (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={`${itemClass} ${item.danger ? 'text-error' : 'text-primary'}`}
              onClick={() => { setOpen(false); item.onClick?.(); }}
            >
              {item.label}
            </button>
          ))}
          {footer && <div className="border-t border-border-subtle mt-1 pt-2 px-3 pb-2">{footer}</div>}
        </div>
      )}
    </div>
  );
}
