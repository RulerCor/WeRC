import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function Dialog({
  children,
  titleId,
  onDismiss,
  className = '',
  busy = false,
}: {
  children: ReactNode;
  titleId: string;
  onDismiss: () => void;
  className?: string;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const source = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => {
      dialog.close();
      if (source instanceof HTMLElement && source.isConnected && !source.closest('[hidden]')) {
        source.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <dialog
      className={className}
      aria-labelledby={titleId}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
