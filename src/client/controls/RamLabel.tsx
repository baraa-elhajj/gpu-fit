import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { GiB } from "../../shared/units.js";
import { formatMemory } from "../copy.js";

export type RamSetting = {
  /** The RAM the board shows, in bytes. */
  bytes: number;
  /** This computer's RAM: typing its amount goes back to it. */
  own: number;
  /** The new RAM in bytes; undefined is this computer's own. */
  onChange: (ram: number | undefined) => void;
};

type Spot = { left: number; top: number; height: number };

const MIN_GB = 1;
const MAX_GB = 4096;

/**
 * The board's "System RAM, 32 GB" label, in HTML over the SVG one, which stays drawn but invisible so
 * this one sits exactly on it: same place, size and baseline, inside `frame`. The size is a button that
 * turns into a field. Enter or leaving the field applies it; Escape doesn't.
 */
export function RamLabel({ frame, fontSize, setting }: { frame: RefObject<HTMLElement | null>; fontSize: number; setting: RamSetting }) {
  const [spot, setSpot] = useState<Spot>();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  // Set while the field is open: its blur on closing must not apply it a second time.
  const open = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const gb = formatMemory(setting.bytes);

  // After every render: the board's scale or layout, or the font loading, may have moved the SVG label.
  // Its box is the font's ascent and descent, so text with that line height shares its baseline.
  useLayoutEffect(() => {
    const measure = () => {
      const label = frame.current?.querySelector("[data-ram-label]");
      if (!frame.current || !label) return setSpot(undefined);
      const box = label.getBoundingClientRect();
      const origin = frame.current.getBoundingClientRect();
      const next = { left: box.left - origin.left, top: box.top - origin.top, height: box.height };
      setSpot((last) => (last && last.left === next.left && last.top === next.top && last.height === next.height ? last : next));
    };
    measure();
    void document.fonts?.ready.then(measure);
  });

  function edit() {
    open.current = true;
    setText(gb);
    setEditing(true);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
  }

  function close(apply: boolean, refocus: boolean) {
    if (!open.current) return;
    open.current = false;
    setEditing(false);
    const value = Number(text);
    if (apply && text.trim() && value >= MIN_GB && value <= MAX_GB && value !== Number(gb)) {
      setting.onChange(value === Number(formatMemory(setting.own)) ? undefined : value * GiB);
    }
    if (refocus) requestAnimationFrame(() => button.current?.focus());
  }

  if (!spot) return null;
  return (
    <span
      style={{ left: spot.left, top: spot.top, height: spot.height, lineHeight: `${spot.height}px`, fontSize }}
      className="absolute font-semibold whitespace-nowrap text-silk"
    >
      System RAM,{" "}
      {editing ? (
        <>
          <input
            ref={input}
            type="number"
            inputMode="decimal"
            min={MIN_GB}
            max={MAX_GB}
            step={1}
            aria-label="System RAM in GB"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") close(true, true);
              else if (event.key === "Escape") close(false, true);
            }}
            onBlur={() => close(true, false)}
            className="w-[3.4em] [appearance:textfield] rounded-sm bg-well px-1 text-right text-white focus:outline-3 focus:outline-white [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />{" "}
          GB
        </>
      ) : (
        <button
          ref={button}
          type="button"
          onClick={edit}
          aria-label={`System RAM, ${gb} GB`}
          title="Change the system RAM"
          className="cursor-pointer rounded-sm underline decoration-dotted underline-offset-[0.2em] hover:decoration-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-silk"
        >
          {gb} GB
        </button>
      )}
    </span>
  );
}
