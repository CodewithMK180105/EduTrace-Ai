import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';

export const buttonVariants = cva('btn', {
  variants: {
    variant: {
      default: 'btn-primary',
      outline: 'btn-secondary',
      ghost: 'btn-ghost',
      destructive: 'btn-danger',
    },
    size: { default: '', icon: 'icon-btn', lg: 'btn-lg' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export function Button({ asChild, busy, disabled, size, variant, className, children, ...props }) {
  const Tag = asChild ? Slot : 'button';
  return (
    <Tag
      className={buttonVariants({ variant, size, className })}
      disabled={asChild ? undefined : disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {busy && <LoaderCircle size={17} className="spin" />}
          {children}
        </>
      )}
    </Tag>
  );
}

export function Loader({ label = 'Loading' }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
