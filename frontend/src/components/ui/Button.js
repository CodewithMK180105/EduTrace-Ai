import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';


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
          {busy && <Orbit />}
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

export function Orbit() {
  return <span className="agent-orbit" aria-hidden="true" />;
}

export function DotWave() {
  return <span className="dot-wave" role="status" aria-label="Loading preview">
    {Array.from({length: 12}, (_, i) => <i key={i} style={{animationDelay: ((i % 4) + Math.floor(i/4)) * 90 + 'ms'}} />)}
  </span>;
}
