import { useEffect, useId, useMemo, useRef, useState, type Dispatch } from "react";
import type { GpuOption, Hardware, HardwareInfo } from "../../shared/types.js";
import { GiB } from "../../shared/units.js";
import { formatMemory, hardwareLabel } from "../copy.js";
import { thisComputer, type Action, type HardwareChoice } from "../state.js";
import { focusSoon, useDismiss } from "./useDismiss.js";

type Row = { id: string; section: string; name: string; memory: number; search: string; choice: HardwareChoice };

const SECTIONS = ["This computer", "NVIDIA", "Apple Silicon"];

/** One row per card and memory size: this computer's cards first, then every NVIDIA card and Apple chip. */
function hardwareRows(info: HardwareInfo, gpus: GpuOption[]): Row[] {
  const mine = thisComputer(info).map((card, index): Row => {
    const memory = card.kind === "nvidia" ? card.vram : card.ram;
    return { id: `this-${index}`, section: SECTIONS[0]!, name: card.name, memory, search: card.name, choice: { kind: "this", index } };
  });
  const picked = gpus.flatMap((gpu) =>
    gpu.memory.map(
      (memory): Row => ({
        id: `${gpu.kind}-${gpu.name}-${memory}`,
        section: gpu.kind === "nvidia" ? SECTIONS[1]! : SECTIONS[2]!,
        name: gpu.name,
        memory,
        search: [gpu.name, ...gpu.aliases].join(" "),
        choice: { kind: "picked", name: gpu.name, memory },
      }),
    ),
  );
  return [...mine, ...picked];
}

/** Every word must appear in the name, an alias, or the size: "4060 16" finds the RTX 4060 Ti 16 GB. */
function matches(row: Row, query: string): boolean {
  const haystack = `${row.search} ${formatMemory(row.memory)} GB`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

function sameChoice(a: HardwareChoice, b: HardwareChoice): boolean {
  if (a.kind === "this") return b.kind === "this" && a.index === b.index;
  return b.kind === "picked" && a.name === b.name && a.memory === b.memory;
}

type PickerProps = {
  info: HardwareInfo;
  gpus?: GpuOption[];
  choice: HardwareChoice;
  ram?: number;
  dispatch: Dispatch<Action>;
};

/** The hardware's place in the question: a button that opens the picker below it. */
export function GpuField({ hardware, ...picker }: PickerProps & { hardware: Hardware }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  function close(refocus: boolean) {
    setOpen(false);
    if (refocus) focusSoon(button);
  }

  useDismiss(box, open, () => close(false));

  return (
    <span ref={box} className="relative inline-block max-wide:static">
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="cursor-pointer rounded-sm font-bold underline decoration-dotted decoration-2 underline-offset-[6px] hover:decoration-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-silk"
      >
        {hardwareLabel(hardware)}
      </button>
      {open && (
        <HardwarePicker
          {...picker}
          hardware={hardware}
          onDone={() => close(true)}
          className="absolute top-full left-0 z-30 mt-3 max-h-[min(560px,70vh)] w-[480px] max-w-[calc(100vw-2rem)] shadow-2xl max-wide:inset-x-0 max-wide:w-auto max-wide:max-w-none"
        />
      )}
    </span>
  );
}

/**
 * Search, this computer's cards, every NVIDIA card and Apple chip, and the system RAM for NVIDIA cards.
 * Floats under the hardware's name, or sits in the board's place when no GPU was found. An Apple
 * chip's memory is the chip's own, so there's no RAM field while one is chosen.
 */
export function HardwarePicker({
  info,
  gpus,
  choice,
  ram,
  dispatch,
  hardware,
  onDone,
  className = "",
}: PickerProps & { hardware?: Hardware; onDone?: () => void; className?: string }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  const all = useMemo(() => hardwareRows(info, gpus ?? []), [info, gpus]);
  const rows = useMemo(() => all.filter((row) => matches(row, query)), [all, query]);
  const current = rows.findIndex((row) => sameChoice(row.choice, choice));

  function pick(row: Row | undefined) {
    if (!row) return;
    dispatch({ type: "chooseHardware", choice: row.choice });
    onDone?.();
  }

  // A new search highlights the current choice when it's listed, else the first row. `current` is
  // left out on purpose: picking closes the list, and the highlight shouldn't jump.
  useEffect(() => setActive(Math.max(0, current)), [query]);

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, listId]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (rows.length) setActive((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(rows[active]);
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Pick the hardware"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !onDone) return;
        event.preventDefault();
        onDone();
      }}
      className={`flex flex-col rounded-lg bg-chip text-[18px] font-medium text-white ${className}`}
    >
      <div className="p-2 pb-1">
        <input
          role="combobox"
          aria-label="Search NVIDIA cards and Apple chips"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="Search GPUs"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          className="w-full rounded-md bg-well px-3 py-2 placeholder:text-white/70 focus:outline-3 focus:outline-white"
        />
      </div>
      <ul id={listId} role="listbox" aria-label="Hardware" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {rows.map((row, i) => (
          <li key={row.id} role="presentation">
            {row.section !== rows[i - 1]?.section && (
              <div role="presentation" className="px-3 pt-3 pb-1 text-[14px] font-semibold tracking-wide text-white/60 uppercase">
                {row.section}
              </div>
            )}
            <div
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(row)}
              className="flex cursor-pointer items-baseline gap-4 rounded-md px-3 py-1.5 aria-selected:bg-white/12"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">{row.name}</span>
              <span className="shrink-0 text-white/70">{formatMemory(row.memory)} GB</span>
              <span aria-hidden className="w-4 shrink-0 text-center">
                {i === current ? "✓" : ""}
              </span>
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-2 text-white/70">No hardware matches "{query.trim()}".</li>}
      </ul>
      {hardware?.kind !== "apple" && <RamField ram={ram ?? info.ram} own={info.ram} dispatch={dispatch} />}
    </div>
  );
}

/**
 * System RAM for NVIDIA cards, this computer's or picked ones: this computer's (`own`) to start with,
 * and editable. Typing this computer's amount goes back to its exact bytes.
 */
function RamField({ ram, own, dispatch }: { ram: number; own: number; dispatch: Dispatch<Action> }) {
  const [text, setText] = useState(formatMemory(ram));
  const id = useId();
  return (
    <div className="flex items-center gap-3 border-t-2 border-well px-5 py-3 text-[16px]">
      <label htmlFor={id} className="flex-1">
        System RAM
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={1}
        max={4096}
        step={1}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const gb = Number(event.target.value);
          if (event.target.value && gb >= 1 && gb <= 4096) {
            dispatch({ type: "setRam", ram: gb === Number(formatMemory(own)) ? undefined : gb * GiB });
          }
        }}
        className="w-20 rounded-md bg-well px-2 py-1 text-right focus:outline-3 focus:outline-white"
      />
      <span>GB</span>
    </div>
  );
}
