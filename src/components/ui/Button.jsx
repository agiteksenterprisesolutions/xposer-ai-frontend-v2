// src/components/ui/Button.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

const Button = React.forwardRef(({
  children,
  variant = 'primary',
  size = 'medium',
  isLoading = false,
  disabled = false,
  fullWidth = false,
  startIcon: StartIcon,
  endIcon: EndIcon,
  className = '',
  type = 'button',
  onClick,
  // With `to`, the button is a router link styled as a button: one control,
  // one Tab stop, instead of a <button> nested in an <a> (WCAG 4.1.2).
  to,
  ...props
}, ref) => {
  const baseClasses = [
    'inline-flex items-center justify-center gap-2',
    'font-semibold tracking-[-0.01em] whitespace-nowrap',
    'rounded-lg border',
    'transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out-xp',
    'focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none disabled:translate-y-0',
    'aria-disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:shadow-none aria-disabled:translate-y-0',
  ].join(' ');

  const variants = {
    primary:
      'bg-accent border-accent text-on-accent shadow-glow hover:bg-accent-hover hover:border-accent-hover hover:-translate-y-px active:translate-y-0 active:bg-accent-active active:border-accent-active',
    secondary:
      'bg-raised border-line text-ink hover:bg-hover hover:border-line-strong active:bg-active',
    outline:
      'bg-transparent border-line text-ink-muted font-medium hover:text-ink hover:bg-hover hover:border-line-strong',
    danger:
      'bg-danger-solid border-danger-solid text-white hover:brightness-110 hover:-translate-y-px active:translate-y-0 active:brightness-95',
    warning:
      'bg-warning-solid border-warning-solid text-ink-inverse hover:brightness-110 hover:-translate-y-px active:translate-y-0 active:brightness-95',
    success:
      'bg-success-solid border-success-solid text-white hover:brightness-110 hover:-translate-y-px active:translate-y-0 active:brightness-95',
    ghost:
      'bg-transparent border-transparent text-ink-muted font-medium hover:text-ink hover:bg-hover active:bg-active',
    link:
      'bg-transparent border-transparent text-link font-medium p-0 h-auto hover:text-link-hover hover:underline underline-offset-4',
  };

  const sizes = {
    small: 'h-8 px-3 text-xs',
    medium: 'h-10 px-4 text-sm',
    large: 'h-12 px-6 text-[0.9375rem]',
    xlarge: 'h-14 px-8 text-base',
    icon: 'h-10 w-10 p-0',
  };

  const widthClass = fullWidth ? 'w-full' : '';
  const variantClass = variants[variant] || variants.primary;
  // The link variant carries no box, so the size paddings would fight it
  const sizeClass = variant === 'link' ? 'text-sm' : (sizes[size] || sizes.medium);
  const iconSize = size === 'small' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  const content = (
    <>
      {isLoading && <Loader2 className={`${iconSize} animate-spin`} aria-hidden="true" />}
      {!isLoading && StartIcon && <StartIcon className={`${iconSize} shrink-0`} aria-hidden="true" />}
      {children}
      {!isLoading && EndIcon && <EndIcon className={`${iconSize} shrink-0`} aria-hidden="true" />}
    </>
  );

  if (to !== undefined) {
    return (
      <Link
        ref={ref}
        to={to}
        onClick={onClick}
        className={`${baseClasses} ${variantClass} ${sizeClass} ${widthClass} no-underline ${className}`}
        {...props}
      >
        {content}
      </Link>
    );
  }

  // While loading, the button stays focusable (XPAI-111, WCAG 2.4.3): a
  // disabled button drops keyboard focus to <body> as it is pressed. It is
  // announced as unavailable and busy, and a second press (a click, or Enter
  // submitting its form) does nothing until the work is done.
  const busy = isLoading;
  const handleClick = (event) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={busy ? undefined : disabled}
      aria-disabled={busy || undefined}
      aria-busy={busy || undefined}
      className={`${baseClasses} ${variantClass} ${sizeClass} ${widthClass} ${className}`}
      onClick={handleClick}
      {...props}
    >
      {content}
    </button>
  );
});

Button.displayName = 'Button';

export default Button;
