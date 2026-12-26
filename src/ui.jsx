import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  BookOpen,
  FileText,
  ChevronDown,
  LoaderCircle,
  Search,
  ChevronRight,
  Leaf,
  Calculator,
  Brain,
  Atom,
  FlaskConical,
  FolderOpen,
} from 'lucide-react'
import { subjectColor } from './data'
export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 42 40" width="38" height="36" aria-hidden="true">
        <path
          fill="#246443"
          d="M20 35C15 28 8 30 3 25V11c8 2 14 6 17 13v11ZM22 35c5-7 12-5 17-10V11c-8 2-14 6-17 13v11Z"
        />
        <path
          fill="#73a07d"
          d="M20 22C14 14 9 14 7 9V3c8 2 12 7 13 15v4ZM22 22c6-8 11-8 13-13V3c-8 2-12 7-13 15v4Z"
        />
      </svg>
      Studywell<span className="brand-period">.</span>
    </span>
  )
}
export function Button({
  icon: Icon,
  children,
  secondary = false,
  busy = false,
  className = '',
  ...props
}) {
  return (
    <button
      className={'btn ' + (secondary ? 'secondary ' : 'primary ') + className}
      {...props}
      disabled={props.disabled || busy}
    >
      {busy ? <LoaderCircle size={17} className="spin" /> : Icon && <Icon size={16} />} {children}
    </button>
  )
}
export function IconBtn({ icon: Icon, label, ...props }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} {...props}>
      <Icon size={18} />
    </button>
  )
}
export function Select({ children, ...props }) {
  return (
    <span className="select-wrap">
      <select {...props}>{children}</select>
      <ChevronDown size={14} />
    </span>
  )
}
export function Badge({ subject }) {
  return <span className={'badge ' + subjectColor(subject)}>{subject}</span>
}
export function SubjectIcon({ subject, size = 19 }) {
  const Icon =
    {
      Biology: Leaf,
      Mathematics: Calculator,
      Psychology: Brain,
      Physics: Atom,
      Chemistry: FlaskConical,
    }[subject] || FileText
  return (
    <span className={'tile ' + subjectColor(subject)}>
      <Icon size={size} />
    </span>
  )
}
export function Empty({ icon: Icon = FolderOpen, title, children }) {
  return (
    <div className="empty">
      <Icon size={30} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}
export function ErrorMsg({ error }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : null
}
export function SearchBox({
  value,
  onChange,
  placeholder = 'Search materials…',
  autoFocus = false,
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <input
        type="search"
        aria-label={placeholder}
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Modal({ title, subtitle, onClose, children, wide = false }) {
  const ref = useRef(null),
    closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const old = document.activeElement
    const body = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const box = ref.current
    const list = () =>
      Array.from(
        box.querySelectorAll(
          'button:not(:disabled),input:not(:disabled),select,textarea,a[href],[tabindex="0"]',
        ),
      ).filter((el) => el.offsetParent !== null)
    ;(box.querySelector('[autofocus]') || list()[0] || box).focus()
    function key(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
      }
      if (e.key === 'Tab') {
        const els = list()
        if (!els.length) return
        if (e.shiftKey && document.activeElement === els[0]) {
          e.preventDefault()
          els.at(-1).focus()
        } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
          e.preventDefault()
          els[0].focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = body
      old?.focus?.()
    }
  }, [])
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className={'modal ' + (wide ? 'wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={ref}
        tabIndex={-1}
      >
        <div className="modal-top">
          <div>
            <h2 id="dialog-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <IconBtn icon={X} label="Close dialog" onClick={onClose} />
        </div>
        {children}
      </section>
    </div>
  )
}
export function TextLink({ children, onClick }) {
  return (
    <button className="text-link" onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  )
}
export function PageHead({ title, description, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  )
}
