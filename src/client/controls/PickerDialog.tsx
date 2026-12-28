import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A picker in a pop-up in the middle of the window, over the dimmed page: the GPU list, from the GPU
 * chip, or the model search, from the model card. It's open while `open` is set. Escape, the close
 * button and a click on the dimmed page call `onClose`; closing puts focus back where it was.
 */
export function PickerDialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<Element | null>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      if (element.open) return;
      returnTo.current = document.activeElement;
      element.showModal();
      // Its search field, which was hidden when React tried to focus it.
      element.querySelector("input")?.focus();
    } else {
      if (element.open) element.close();
      if (returnTo.current instanceof HTMLElement && returnTo.current.isConnected) returnTo.current.focus();
      returnTo.current = null;
    }
  }, [open]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => open && onClose()}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
      // The dialog's own box is only reached around its content: that's the dimmed page.
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto h-[min(640px,calc(100dvh-3rem))] w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-xl bg-chip p-0 text-white shadow-2xl backdrop:bg-black/45 open:flex open:flex-col motion-safe:animate-pop"
    >
      {open && (
        <>
          <h2 id={titleId} className="px-5 pt-4 pb-1 pr-14 text-[20px] leading-tight font-bold">
            {title}
          </h2>
          {children}
          {/* Last, so opening focuses the search field first. */}
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute top-3 right-3 grid size-9 cursor-pointer place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-3 focus-visible:outline-white"
          >
            <svg viewBox="0 0 16 16" aria-hidden className="size-4 stroke-current" strokeWidth={2} strokeLinecap="round">
              <path d="M3 3l10 10M13 3 3 13" />
            </svg>
          </button>
        </>
      )}
    </dialog>
  );
}
