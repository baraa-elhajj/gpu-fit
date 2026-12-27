import { useEffect, useId, useRef } from "react";

export type Alert = {
  tone: "error" | "warning";
  title: string;
  message: string;
  /** A button that may fix it, such as Try again. */
  action?: { label: string; run: () => void };
};

const BUTTON =
  "cursor-pointer rounded-md px-4 py-2 text-[16px] font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white";

/**
 * A warning or an error, in a small dialog in the middle of the window over a dimmed page. It's open
 * while `alert` is set. Its buttons and Escape call `onDismiss`; closing puts focus back where it was.
 */
export function AlertDialog({ alert, onDismiss }: { alert?: Alert; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<Element | null>(null);
  const titleId = useId();
  const messageId = useId();
  const open = alert !== undefined;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      if (!element.open) {
        returnTo.current = document.activeElement;
        element.showModal();
      }
      main.current?.focus();
    } else {
      if (element.open) element.close();
      if (returnTo.current instanceof HTMLElement && returnTo.current.isConnected) returnTo.current.focus();
      returnTo.current = null;
    }
  }, [open]);

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      // Escape can close it without a cancel the page may stop: it's still dismissed.
      onClose={() => alert && onDismiss()}
      className="m-auto w-[min(440px,calc(100vw-2.5rem))] rounded-xl bg-chip p-6 text-white shadow-2xl backdrop:bg-black/45 motion-safe:animate-pop"
    >
      {alert && (
        <div className="flex gap-4">
          <AlertIcon tone={alert.tone} />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-[20px] leading-tight font-bold">
              {alert.title}
            </h2>
            <p id={messageId} className="mt-2 text-[17px] font-medium">
              {alert.message}
            </p>
            <div className="mt-5 flex justify-end gap-3">
              {alert.action ? (
                <>
                  <button type="button" onClick={onDismiss} className={`${BUTTON} bg-white/10 hover:bg-white/16`}>
                    Close
                  </button>
                  <button ref={main} type="button" onClick={alert.action.run} className={`${BUTTON} bg-white text-chip hover:bg-white/90`}>
                    {alert.action.label}
                  </button>
                </>
              ) : (
                <button ref={main} type="button" onClick={onDismiss} className={`${BUTTON} bg-white text-chip hover:bg-white/90`}>
                  OK
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** A red circle for an error, an amber triangle for a warning, each with an exclamation mark. */
function AlertIcon({ tone }: { tone: Alert["tone"] }) {
  const error = tone === "error";
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="mt-0.5 size-8 shrink-0">
      {error ? (
        <circle cx="16" cy="16" r="15" className="fill-mark-no" />
      ) : (
        <path d="M16 3.5 29.5 28H2.5Z" strokeWidth={3} strokeLinejoin="round" className="fill-mark-slow stroke-mark-slow" />
      )}
      <rect x="14.5" y={error ? 7.5 : 11} width="3" height={error ? 11 : 9} rx="1.5" className="fill-chip" />
      <circle cx="16" cy={error ? 23 : 24} r="1.9" className="fill-chip" />
    </svg>
  );
}
