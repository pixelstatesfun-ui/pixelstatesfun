/*
 * Small building blocks shared by all modtools tabs.
 * Styling lives in styles/default.css under the "modtools" comment.
 */
import { useState, useEffect } from 'preact/hooks';
import { t } from 'ttag';

import Icon from './icons.jsx';
import copyTextToClipboard from '../../utils/clipboard.js';
import { cdn } from '../../utils/utag.js';

/* a titled box, optionally with a button row on the right of the title */
export function Card({
  title, icon, danger, aside, children,
}) {
  return (
    <section className={danger ? 'mt-card danger' : 'mt-card'}>
      {(title || aside) && (
        <header className="mt-card-head">
          {title && (
            <h3>
              {icon && <Icon name={icon} size={18} />}
              {title}
            </h3>
          )}
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/* label above a control */
export function Field({
  label, hint, children, wide,
}) {
  return (
    <label className={wide ? 'mt-field wide' : 'mt-field'}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/* row of pill buttons where exactly one is active */
export function Chips({ options, value, onChange }) {
  return (
    <div className="mt-chips" role="group">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >{label}</button>
      ))}
    </div>
  );
}

/* scrollable tab bar with icons: items are [id, label, icon] */
export function PillTabs({
  items, value, onChange, className = '',
}) {
  return (
    <nav className={`mt-tabs ${className}`.trim()} role="tablist">
      {items.map(([id, label, icon]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
        >
          {icon && <Icon name={icon} size={18} />}
          {label}
        </button>
      ))}
    </nav>
  );
}

/* round tool buttons, items are { id, icon, label, danger } */
export function ToolGrid({ tools, value, onChange }) {
  return (
    <div className="mt-grid" role="group">
      {tools.map(({
        id, icon, label, danger,
      }) => (
        <button
          key={id}
          type="button"
          className={danger ? 'danger' : ''}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          <Icon name={icon} size={24} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/* destructive actions need a second tap within 4 seconds */
export function RunButton({
  label, confirm, disabled, busy, onRun,
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  useEffect(() => setArmed(false), [confirm]);

  return (
    <button
      type="button"
      className={armed ? 'mt-run confirm' : 'mt-run'}
      disabled={disabled || busy}
      onClick={() => {
        if (confirm && !armed) {
          setArmed(true);
          return undefined;
        }
        setArmed(false);
        return onRun();
      }}
    >{busy ? '…' : (armed ? confirm : label)}</button>
  );
}

/* one colour of a palette per button, `colors` are CSS colours */
export function PaletteGrid({
  colors, value, onChange, label,
}) {
  return (
    <div className="mt-palette" role="group" aria-label={label}>
      {colors.map((color, index) => (
        index === 0 ? null : (
          <button
            key={color + index}
            type="button"
            aria-label={`${label} ${index}`}
            aria-pressed={value === index}
            style={{ backgroundColor: color }}
            onClick={() => onChange(index)}
          />
        )
      ))}
    </div>
  );
}

/* inline message, kind is "ok", "warn" or "info" */
export function Notice({ kind = 'info', children }) {
  if (!children) return null;
  return (
    <p className={`mt-notice ${kind}`} role="status">{children}</p>
  );
}

/* label on the left, value on the right */
export function DataRow({ label, children }) {
  return (
    <div className="mt-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

export function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button
      type="button"
      className="mt-copy"
      title={t`Copy to Clipboard`}
      onClick={() => {
        copyTextToClipboard(text);
        setDone(true);
      }}
    >
      {label || text}
      <Icon name={done ? 'check' : 'copy'} size={15} />
    </button>
  );
}

export function Flag({ country }) {
  const code = (country || '').toLowerCase();
  if (!/^[a-z]{2}$/.test(code) || code === 'xx') {
    return <span className="mt-flag-none">??</span>;
  }
  return (
    <img
      className="mt-flag"
      alt={code.toUpperCase()}
      src={cdn`/cf/${code}.gif`}
    />
  );
}

/* collapsible section used on the general tab */
export function Fold({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-card mt-fold">
      <button
        type="button"
        className="mt-head"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
        <Icon name={open ? 'down' : 'right'} size={16} />
      </button>
      {open && children}
    </section>
  );
}

export function NotAllowed() {
  return (
    <div className="content">
      <h1>{t`Not Allowed`}</h1>
    </div>
  );
}
