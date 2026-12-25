import { type ReactNode, type KeyboardEventHandler, useLayoutEffect, useRef } from "react";
import { usePageScrollLock } from "./usePageScrollLock";

interface ModalProps {
  children: ReactNode;
  className: string;
  labelledBy: string;
  onDismiss: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
}

export function Modal({ children, className, labelledBy, onDismiss, onKeyDown }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  usePageScrollLock(true);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-modal-focus]")?.focus({ preventScroll: true });

    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={"site-modal " + className}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
      onKeyDown={onKeyDown}
    >
      {children}
    </dialog>
  );
}
