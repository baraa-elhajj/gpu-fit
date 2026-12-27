import type { ReactNode } from "react";

/**
 * A control panel in `chip` with white text: a title row, then the control. Before a model loads
 * it stays in place, faded, so the board doesn't move when the controls arrive.
 */
export function Panel({ title, titleId, aside, empty, children }: { title: string; titleId: string; aside?: ReactNode; empty?: boolean; children?: ReactNode }) {
  return (
    <section aria-labelledby={titleId} className={`min-w-0 rounded-lg px-5 pt-3.5 pb-4 text-white ${empty ? "bg-chip/35 text-white/75" : "bg-chip"}`}>
      <div className="flex min-h-7 items-center justify-between gap-4 text-[17px] font-semibold">
        <h2 id={titleId}>{title}</h2>
        {aside}
      </div>
      <div className="mt-2.5 min-h-[74px]">{children}</div>
    </section>
  );
}
