import type { RefObject } from "react";
import { CHOOSE_MODEL } from "../copy.js";

type ModelCardProps = { cardRef: RefObject<HTMLButtonElement | null>; name?: string; owner?: string; label: string; onClick: () => void };

/**
 * The model, in a card at the top of the page like a chip package, wired down to the GPU chip on the
 * board. It opens the model search. With no model, a dashed slot that says "Choose LLM model". Below
 * 900px it comes last in the header, right above the board, so the wire crosses nothing.
 */
export function ModelCard({ cardRef, name, owner, label, onClick }: ModelCardProps) {
  const base =
    "relative flex min-h-[112px] w-[400px] shrink-0 cursor-pointer items-center gap-4 rounded-lg px-6 py-4 text-left outline-offset-4 hover:outline-2 hover:outline-silk/60 focus-visible:outline-3 focus-visible:outline-silk max-wide:order-last max-wide:min-h-[96px] max-wide:w-full";
  if (!name) {
    return (
      <button ref={cardRef} type="button" aria-label={label} aria-haspopup="dialog" onClick={onClick} className={`${base} border-[3px] border-dashed border-silk text-silk`}>
        <svg viewBox="0 0 24 24" aria-hidden className="size-8 shrink-0 fill-none stroke-current" strokeWidth={2.5} strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 5 5" />
        </svg>
        <span className="text-[24px] leading-tight font-bold">{CHOOSE_MODEL}</span>
      </button>
    );
  }
  return (
    <button ref={cardRef} type="button" aria-label={label} aria-haspopup="dialog" onClick={onClick} className={`${base} bg-chip text-white shadow-lg`}>
      {/* The package's inner frame and pin 1's dot, as on the board's chips. */}
      <span aria-hidden className="pointer-events-none absolute inset-2 rounded border-2 border-well" />
      <span aria-hidden className="absolute top-4 left-4 size-2 rounded-full bg-well" />
      <span className="min-w-0 flex-1 pl-2">
        <span className="block text-[14px] font-semibold tracking-wide text-white/60 uppercase">Model</span>
        <span className="block text-[26px] leading-tight font-bold wrap-anywhere">{name}</span>
        {owner && <span className="block text-[16px] font-medium wrap-anywhere text-white/70">{owner}</span>}
      </span>
      <svg viewBox="0 0 14 8" aria-hidden className="mr-1 h-2.5 w-4 shrink-0 fill-none stroke-white/60" strokeWidth={2.2}>
        <path d="M1 1 7 7 13 1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
