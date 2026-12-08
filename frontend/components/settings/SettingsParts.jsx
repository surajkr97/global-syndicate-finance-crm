/** One settings group: title and help in a left column, fields on the right. */
export function SettingsSection({ title, help, children, footer, as: Tag = 'section', ...rest }) {
  return (
    <Tag className="panel" {...rest}>
      <div className="grid gap-4 p-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-[15px] font-semibold text-primary">{title}</h2>
          {help && <p className="mt-1 text-[13px] text-muted max-w-prose">{help}</p>}
        </div>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
      {footer && (
        <div className="flex items-center gap-3 border-t border-border-subtle bg-surface-elevated px-5 py-3">{footer}</div>
      )}
    </Tag>
  );
}

export function Field({ label, help, children }) {
  return (
    <label className="block">
      <span className="block text-[13px] font-medium text-primary mb-1">{label}</span>
      {children}
      {help && <span className="block mt-1 text-xs text-muted">{help}</span>}
    </label>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <p role="alert" className="text-[13px] text-error">{children}</p>;
}
