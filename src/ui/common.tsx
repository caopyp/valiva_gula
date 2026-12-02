import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../state/store';

/** Číselný vstup; dĺžky sa zobrazujú v jednotkách projektu (m / mm), interne v metroch. */
export function NumInput({
  value,
  onChange,
  kind = 'len',
  min,
  max,
  step,
  disabled,
  title,
  width,
}: {
  value: number;
  onChange: (v: number) => void;
  kind?: 'len' | 'deg' | 'count' | 'plain';
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  title?: string;
  width?: number;
}) {
  const units = useStore((s) => s.project.units);
  const f = kind === 'len' && units === 'mm' ? 1000 : 1;
  const digits = kind === 'count' ? 0 : kind === 'len' ? (units === 'mm' ? 0 : 3) : 2;
  const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * f * 10 ** digits) / 10 ** digits) : '');
  const [text, setText] = useState(fmt(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(fmt(value));
  }, [value, units, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const raw = text.replace(',', '.').trim();
    let v = Number(raw);
    if (raw === '' || !Number.isFinite(v)) {
      setText(fmt(value));
      return;
    }
    v = v / f;
    if (kind === 'count') v = Math.round(v);
    if (min != null && v < min) v = min;
    if (max != null && v > max) v = max;
    if (Math.abs(v - value) > 1e-12) onChange(v);
    setText(fmt(v));
  };
  const unit = kind === 'len' ? units : kind === 'deg' ? '°' : '';
  return (
    <span className="num">
      <input
        type="text"
        inputMode="decimal"
        value={text}
        disabled={disabled}
        title={title}
        style={width ? { width } : undefined}
        onFocus={() => setFocus(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocus(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(fmt(value));
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const s = (step ?? (kind === 'deg' ? 5 : kind === 'count' ? 1 : 0.1)) * (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
            let v = value + s;
            if (min != null && v < min) v = min;
            if (max != null && v > max) v = max;
            onChange(Math.round(v * 1e6) / 1e6);
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </span>
  );
}

export function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return (
    <input
      type="text"
      className="text"
      value={t}
      placeholder={placeholder}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => t !== value && onChange(t)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="row" title={hint}>
      <span className="row-label">{label}</span>
      <span className="row-value">{children}</span>
    </label>
  );
}

export function Check({ label, checked, onChange, title }: { label: string; checked: boolean; onChange: (v: boolean) => void; title?: string }) {
  return (
    <label className="check" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Group({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="group">
      <div className="group-title">
        <span>{title}</span>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="modal-head">
          <b>{title}</b>
          <button className="icon" onClick={onClose} title="Zavrieť">
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function fmtNum(v: number, d = 2) {
  return v.toFixed(d).replace('.', ',');
}
