'use client';

import { Search } from 'lucide-react';

export default function SearchBox({ value, onChange, placeholder, className = '', ...rest }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={14} aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full pl-8 pr-3 text-[14px] font-normal border border-border-strong rounded-md bg-surface text-primary placeholder:text-muted focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
        {...rest}
      />
    </div>
  );
}
