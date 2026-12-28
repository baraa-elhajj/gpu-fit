import { useId } from "react";
import type { Hardware } from "../../shared/types.js";
import { formatMemory } from "../copy.js";
import type { BoardState } from "../theme.js";
import { ROWS, type BoardLayout, type ChipFill } from "./layout.js";

// Sizes from the PRD, in board units: 1 unit is 1px when the board isn't shrunk.
const CHIP = 66;
const GAP = 12;
const STEP = CHIP + GAP;
const FRAME = 8;
const WELL = CHIP - 2 * FRAME;
const GRID_HEIGHT = ROWS * CHIP + (ROWS - 1) * GAP;
const GPU = 176;
const GPU_PINS = 9;
const LABEL_Y = 24;
const GRID_TOP = 60;
/** Room between the GPU and its memory for traces to bend at 45 degrees. */
const GPU_GAP = 72;
const LINK = 112;
const LINK_LINES = 8;
const MODULE_PAD = 20;
const TRACE = 3;
/** Small screens: an Apple pool wraps under itself, at most this many columns a band. */
const MAX_BAND_COLUMNS = 6;
/** Between two bands of a wrapped pool; wider when the GPU limit's label sits there. */
const BAND_GAP = 28;
const BAND_GAP_WITH_LABEL = 56;
/** The smallest board text on screen, in px, when the board is shrunk; capped so labels keep their room. */
const MIN_TEXT = 11;
const LABEL_SIZE = 18;
const MAX_LABEL_SIZE = 30;
const GPU_NAME_SIZE = 19;
const MAX_GPU_NAME_SIZE = 24;
/** The line under the GPU's name, "This computer". At least 12px on screen. */
const NOTE_SIZE = 14;
const MIN_NOTE = 12;
/** A model loads: all its chips fill in this long, one after another. */
const FILL_MS = 500;
const CHEVRON_STEP_MS = 400;
/** How far pins stick out of a package. */
export const PIN = 12;
/** A package's pins along a 176 edge; links land on the middle seven. */
const pinAt = (i: number) => 16 + (i * (GPU - 32)) / (GPU_PINS - 1);
/** Where the link from the model card lands on the GPU's top edge: pins 1 to 7. */
export const LINK_PINS = Array.from({ length: 7 }, (_, i) => pinAt(i + 1));

const gridWidth = (columns: number) => Math.max(0, columns * STEP - GAP);
const rowCenter = (row: number) => GRID_TOP + row * STEP + CHIP / 2;
const gpuTop = GRID_TOP + (GRID_HEIGHT - GPU) / 2;

/**
 * Chips laid out from `x, y`: top to bottom, then the next column. After `columns` columns a grid
 * wraps under itself into another band `bandStep` lower, like lines of text.
 */
type Grid = { x: number; y: number; columns: number; bandStep: number };

/** A grid that never wraps. */
const unwrapped = (x: number, y: number): Grid => ({ x, y, columns: Infinity, bandStep: 0 });

/** Height of `count` chips stacked in one column, at most a full column. */

function chipAt(grid: Grid, i: number): { x: number; y: number } {
  const column = Math.floor(i / ROWS);
  const band = Math.floor(column / grid.columns);
  return { x: grid.x + (column % grid.columns) * STEP, y: grid.y + band * grid.bandStep + (i % ROWS) * STEP };
}

/**
 * Where the GPU limit line falls: the band, the column gap it starts in, and how far down the next
 * column the limit reaches, in chips. A line between two bands closes the first.
 */
export function limitSpot(chips: number, columnsPerBand: number) {
  const full = Math.floor(chips / ROWS + 1e-9);
  const rest = chips - full * ROWS;
  let band = Math.floor(full / columnsPerBand);
  if (band > 0 && rest <= 1e-6 && full % columnsPerBand === 0) band -= 1;
  return { band, column: band ? full - band * columnsPerBand : full, rest };
}

/** What the link from the model to the GPU shows: no model yet, one being read, or the verdict. */
export type LinkStatus = "none" | "reading" | "yes" | "slow" | "no";

type Box = { x: number; y: number; width: number; height: number };

/** Parallel lines running along y (`vertical`) or x, from `from` to `to`, one at each of `across`. */
export type Bus = { vertical: boolean; from: number; to: number; across: number[] };

/**
 * Where each part of the board goes, before any shrinking. `vertical` (small screens) puts an
 * NVIDIA card's RAM under its VRAM, with the link running down and RAM's label under the module,
 * and wraps an Apple pool into bands of at most six columns, balanced. `gpu` is the GPU chip's box,
 * for the button laid over it and the wire from the model card.
 */
export function boardGeometry(hardware: Hardware, layout: BoardLayout, vertical = false) {
  return { ...memoryGeometry(hardware, layout, vertical), gpu: { x: 0, y: gpuTop, width: GPU, height: GPU } as Box };
}

function memoryGeometry(hardware: Hardware, layout: BoardLayout, vertical: boolean) {
  const memoryX = GPU + GPU_GAP;
  const [first, second] = layout.regions;
  if (hardware.kind === "apple") {
    const bands = vertical ? Math.max(1, Math.ceil(first!.columns / MAX_BAND_COLUMNS)) : 1;
    const columns = Math.ceil(first!.columns / bands);
    const firstEnd = memoryX + gridWidth(columns);
    // The GPU limit's label sits under the band holding the line.
    const labelBand = layout.gpuLimitChips === undefined ? -1 : limitSpot(layout.gpuLimitChips, columns).band;
    const bandStep = GRID_HEIGHT + (labelBand >= 0 && labelBand < bands - 1 ? BAND_GAP_WITH_LABEL : BAND_GAP);
    const bottom = GRID_TOP + (bands - 1) * bandStep + GRID_HEIGHT;
    return {
      kind: "apple",
      memory: { x: memoryX, y: GRID_TOP, columns, bandStep } as Grid,
      firstEnd,
      width: firstEnd,
      height: bottom + 44,
    } as const;
  }
  const vramWidth = gridWidth(first!.columns);
  const firstEnd = memoryX + vramWidth;
  const memory = unwrapped(memoryX, GRID_TOP);
  const moduleWidth = gridWidth(second!.columns) + 2 * MODULE_PAD;
  const moduleHeight = GRID_HEIGHT + 2 * MODULE_PAD;
  if (!vertical) {
    const moduleX = firstEnd + LINK;
    const width = moduleX + moduleWidth;
    return {
      kind: "nvidia",
      memory,
      firstEnd,
      module: { x: moduleX, y: GRID_TOP - MODULE_PAD, width: moduleWidth, height: moduleHeight },
      ramLabel: { x: moduleX, y: LABEL_Y },
      link: { vertical: false, from: firstEnd - CHIP / 2, to: moduleX + FRAME, at: GRID_TOP + GRID_HEIGHT / 2 } as LinkLine,
      width,
      height: GRID_TOP + GRID_HEIGHT + MODULE_PAD + 8,
    } as const;
  }
  // The link drops from the middle of VRAM; the module sits under it, starting at the left edge when
  // it's wide enough.
  const at = memoryX + vramWidth / 2;
  const moduleY = GRID_TOP + GRID_HEIGHT + LINK;
  const moduleX = Math.max(0, at - moduleWidth / 2);
  const labelY = moduleY + moduleHeight + 30;
  return {
    kind: "nvidia",
    memory,
    firstEnd,
    module: { x: moduleX, y: moduleY, width: moduleWidth, height: moduleHeight },
    ramLabel: { x: moduleX, y: labelY },
    link: { vertical: true, from: GRID_TOP + GRID_HEIGHT - CHIP / 2, to: moduleY + FRAME, at } as LinkLine,
    width: Math.max(firstEnd, moduleX + moduleWidth),
    height: labelY + 10,
  } as const;
}

/** The link's line: `from` and `to` run along it, `at` is its middle across. */
type LinkLine = { vertical: boolean; from: number; to: number; at: number };

export type BoardProps = {
  hardware: Hardware;
  layout: BoardLayout;
  state: BoardState;
  /** One sentence for screen readers. */
  label: string;
  scale: number;
  /** Small screens: RAM under VRAM. */
  vertical?: boolean;
  /** A model just loaded: chips fill in order. */
  fillIn?: boolean;
  /** A header is being read: a highlight sweeps the empty chips. */
  sweep?: boolean;
  /**
   * The RAM label is an editable HTML label laid over the board (`RamLabel`): draw it invisible, as
   * `data-ram-label`, for that one to measure and cover.
   */
  ramEditable?: boolean;
  /** Under the GPU's name, such as "This computer". */
  gpuNote?: string;
};

/** Labels' size in board units: shrunk boards keep their text readable, up to the room the labels have. */
export function labelSizeFor(scale: number): number {
  return Math.min(MAX_LABEL_SIZE, Math.max(LABEL_SIZE, MIN_TEXT / scale));
}

/** Where a chip falls in the fill order, for the fill-in motion; and whether it's the last one filled. */
type Order = { rank: number; total: number; last: boolean };

/**
 * The circuit board, read left to right: the GPU, its memory, the link, system RAM,
 * then whatever has nowhere to go, running off the screen.
 */
export function Board({
  hardware,
  layout,
  state,
  label,
  scale,
  vertical = false,
  fillIn = false,
  sweep = false,
  ramEditable = false,
  gpuNote,
}: BoardProps) {
  const hatch = useId();
  const chipsClip = useId();
  const sheen = useId();
  const geometry = boardGeometry(hardware, layout, vertical);
  const [first, second] = layout.regions;
  const memoryEnd = geometry.firstEnd;
  const labelSize = labelSizeFor(scale);
  const nameSize = Math.min(MAX_GPU_NAME_SIZE, Math.max(GPU_NAME_SIZE, MIN_TEXT / scale));
  const noteSize = Math.max(NOTE_SIZE, MIN_NOTE / scale);

  // Chips fill VRAM (or the pool) first, then RAM: count them in that order.
  const groups = layout.regions.map((region) => region.chips);
  const filled = groups.map((chips) => chips.filter(isFilled).length);
  const total = filled.reduce((a, b) => a + b, 0);
  const orders = groups.map((chips, g) => {
    const before = filled.slice(0, g).reduce((a, b) => a + b, 0);
    return (i: number): Order | undefined =>
      isFilled(chips[i]!)
        ? { rank: before + i, total, last: layout.lastFilled?.region === g && layout.lastFilled.chip === i }
        : undefined;
  });
  const ram = geometry.kind === "nvidia" ? unwrapped(geometry.module.x + MODULE_PAD, geometry.module.y + MODULE_PAD) : undefined;
  const chipGrids = [{ grid: geometry.memory, count: first!.chips.length }];
  if (ram) chipGrids.push({ grid: ram, count: second!.chips.length });

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      width={geometry.width * scale}
      height={geometry.height * scale}
      className="shrink-0 overflow-visible"
    >
      <defs>
        <pattern id={hatch} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" className="fill-well" />
          <rect width="3" height="8" className="fill-hatch" />
        </pattern>
        {sweep && (
          <>
            <clipPath id={chipsClip}>
              {chipGrids.flatMap(({ grid, count }) =>
                Array.from({ length: count }, (_, i) => {
                  const { x, y } = chipAt(grid, i);
                  return <rect key={`${grid.x} ${grid.y} ${i}`} x={x + FRAME} y={y + FRAME} width={WELL} height={WELL} />;
                }),
              )}
            </clipPath>
            <linearGradient id={sheen}>
              <stop offset="0" className="[stop-color:var(--color-silk)] [stop-opacity:0]" />
              <stop offset="0.5" className="[stop-color:var(--color-silk)] [stop-opacity:0.3]" />
              <stop offset="1" className="[stop-color:var(--color-silk)] [stop-opacity:0]" />
            </linearGradient>
          </>
        )}
      </defs>

      <Traces memoryEnd={memoryEnd} />

      {geometry.kind === "nvidia" && (
        <>
          <RamModule {...geometry.module} />
          <Link {...geometry.link} slow={state === "slow"} />
          <Label x={geometry.memory.x} y={LABEL_Y} size={labelSize}>
            VRAM, {formatMemory(first!.bytes)} GB
          </Label>
          <Label {...geometry.ramLabel} size={labelSize} ram hidden={ramEditable}>
            System RAM, {formatMemory(second!.bytes)} GB
          </Label>
          <Chips grid={ram!} chips={second!.chips} hatch={hatch} order={orders[1]!} fillIn={fillIn} />
        </>
      )}
      {hardware.kind === "apple" && (
        <Label x={geometry.memory.x} y={LABEL_Y} size={labelSize}>
          Unified memory, {formatMemory(first!.bytes)} GB
        </Label>
      )}

      {/* A small screen's GPU chip has room for its name only. */}
      <Gpu name={hardware.name} size={nameSize} noteSize={noteSize} note={vertical ? undefined : gpuNote} />
      <Chips grid={geometry.memory} chips={first!.chips} hatch={hatch} order={orders[0]!} fillIn={fillIn} />

      {hardware.kind === "apple" && layout.gpuLimitChips !== undefined && (
        <GpuLimit
          grid={geometry.memory}
          end={memoryEnd}
          chips={layout.gpuLimitChips}
          size={labelSize}
          text={`GPU limit, ${formatMemory(hardware.gpuLimit)} GB${hardware.source === "picked" ? " (estimated)" : ""}`}
        />
      )}

      {sweep && (
        <g clipPath={`url(#${chipsClip})`} aria-hidden className="pointer-events-none">
          <rect
            width={WELL * 4}
            height={geometry.height}
            fill={`url(#${sheen})`}
            style={{ "--sweep-to": `${geometry.width + WELL * 4}px` } as React.CSSProperties}
            className="opacity-0 transform-fill motion-safe:animate-sweep motion-safe:opacity-100"
          />
        </g>
      )}
    </svg>
  );
}

type LabelProps = { x: number; y: number; size: number; children: React.ReactNode; ram?: boolean; hidden?: boolean };

function Label({ x, y, size, children, ram, hidden }: LabelProps) {
  return (
    <text x={x} y={y} style={{ fontSize: size }} data-ram-label={ram || undefined} className={`fill-silk font-semibold ${hidden ? "opacity-0" : ""}`}>
      {children}
    </text>
  );
}

type GpuProps = { name: string; size: number; noteSize: number; note?: string };

/**
 * The GPU: a 176 package with metal pins top and bottom, its name, and a small chevron, since
 * clicking it opens the hardware picker.
 */
function Gpu({ name, size, noteSize, note }: GpuProps) {
  const pins = Array.from({ length: GPU_PINS }, (_, i) => pinAt(i));
  return (
    <g transform={`translate(0 ${gpuTop})`}>
      {pins.map((x) => (
        <g key={x} className="fill-metal">
          <rect x={x - 3} y={-PIN} width={6} height={PIN + 2} />
          <rect x={x - 3} y={GPU - 2} width={6} height={PIN + 2} />
        </g>
      ))}
      <rect width={GPU} height={GPU} rx={8} className="fill-chip" data-gpu />
      <rect x={12} y={12} width={GPU - 24} height={GPU - 24} rx={4} fill="none" strokeWidth={2} className="stroke-well" />
      <foreignObject x={12} y={12} width={GPU - 24} height={GPU - 24}>
        <div style={{ fontSize: size }} className="flex h-full flex-col items-center justify-center px-3 text-center leading-tight text-white">
          <span className="font-bold">{name}</span>
          {note && (
            <span style={{ fontSize: noteSize }} className="mt-1 font-medium text-white/70">
              {note}
            </span>
          )}
          <PickHint />
        </div>
      </foreignObject>
    </g>
  );
}

/** A small chevron under the GPU's name: clicking the chip opens a list. */
function PickHint() {
  return (
    <svg viewBox="0 0 14 8" aria-hidden className="mt-2 h-[0.4em] w-[0.7em] shrink-0 overflow-visible fill-none stroke-white/60" strokeWidth={2.2}>
      <path d="M1 1 7 7 13 1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const FLOW = { yes: "0.8s", slow: "3.6s" };

/**
 * The link from the model card down to the GPU, which shows the verdict. No model yet: faint dashes, which
 * march toward the GPU while a header is read. Yes: the lines draw in, and signals run along them.
 * Slow: thicker lines, and the signals crawl. No: the two halves meet, then snap apart, leaving a
 * torn gap. Each verdict replays its motion when it arrives.
 */
export function ModelLink({ vertical, from, to, across, status }: Bus & { status: LinkStatus }) {
  const line = (a: number, start: number, end: number) =>
    vertical ? { x1: a, x2: a, y1: start, y2: end } : { x1: start, x2: end, y1: a, y2: a };

  if (status === "none" || status === "reading") {
    return (
      <g key={status} data-link={status} strokeWidth={2.5} strokeDasharray="6 8" className="stroke-silk opacity-45">
        {across.map((a) => (
          <line key={a} {...line(a, from, to)} className={status === "reading" ? "motion-safe:animate-link-march" : undefined} />
        ))}
      </g>
    );
  }

  if (status === "no") {
    const gap = Math.min(36, (to - from) * 0.4);
    const middle = (from + to) / 2;
    // Torn ends: each line breaks a little nearer one side or the other.
    const tear = (i: number) => [5, -3, 1, -5, 4, -2, 3][i % 7]!;
    const half = (side: -1 | 1) => {
      const snap = `${(-side * gap) / 2}px`;
      return (
        <g
          style={{ "--snap-x": vertical ? "0px" : snap, "--snap-y": vertical ? snap : "0px" } as React.CSSProperties}
          className="transform-fill motion-safe:animate-link-snap"
        >
          {across.map((a, i) => {
            const end = middle + side * (gap / 2) + tear(i);
            const [x, y] = vertical ? [a, end] : [end, a];
            return (
              <g key={a}>
                <line {...line(a, side < 0 ? from : to, end)} strokeWidth={TRACE} className="stroke-metal" />
                <circle cx={x} cy={y} r={3.5} className="fill-metal" />
              </g>
            );
          })}
        </g>
      );
    };
    return (
      <g key={status} data-link={status}>
        {half(-1)}
        {half(1)}
      </g>
    );
  }

  const slow = status === "slow";
  return (
    <g key={status} data-link={status}>
      <g strokeWidth={slow ? 5 : TRACE} className="stroke-metal">
        {across.map((a, i) => (
          <line
            key={a}
            {...line(a, from, to)}
            pathLength={1}
            strokeDasharray={1}
            style={{ animationDelay: `${i * 30}ms` }}
            className="motion-safe:animate-link-draw"
          />
        ))}
      </g>
      {/* The signals start once the lines are drawn. Standing still they'd read as a broken line: none without motion. */}
      <g strokeWidth={slow ? 3 : 2.5} strokeDasharray="8 34" strokeLinecap="round" className="stroke-silk motion-reduce:hidden motion-safe:animate-link-late">
        {across.map((a, i) => (
          <line
            key={a}
            {...line(a, from, to)}
            style={{ animationDuration: FLOW[status], animationDelay: `${-i * 110}ms` }}
            className="motion-safe:animate-link-flow"
          />
        ))}
      </g>
    </g>
  );
}

const isFilled = (fill: ChipFill) => fill.weights + fill.context > 0;

/** The fill-in motion for one chip: its share of the 500 ms, after the chips before it. */
function FillIn({ order, active, children }: { order?: Order; active: boolean; children: React.ReactNode }) {
  if (!active || !order) return <g>{children}</g>;
  const share = FILL_MS / order.total;
  return (
    <g
      style={{ animationDuration: `${share}ms`, animationDelay: `${order.rank * share}ms` }}
      className="origin-top transform-fill motion-safe:animate-chip-fill"
    >
      {children}
    </g>
  );
}

type ChipProps = { x: number; y: number; fill: ChipFill; hatch: string; order?: Order; fillIn: boolean };

/** One memory chip: a dark package with metal pads, and a well that fills top to bottom. */
function Chip({ x, y, fill, hatch, order, fillIn }: ChipProps) {
  const filled = fill.weights + fill.context;
  return (
    <g transform={`translate(${x} ${y})`} data-chip data-hatched={fill.reserved > 0 || undefined} data-last-filled={order?.last || undefined}>
      {[10, 28, 46].map((padX) => (
        <g key={padX} className="fill-metal">
          <rect x={padX} y={-4} width={10} height={6} />
          <rect x={padX} y={CHIP - 2} width={10} height={6} />
        </g>
      ))}
      <rect width={CHIP} height={CHIP} rx={5} className="fill-chip" />
      <rect x={FRAME} y={FRAME} width={WELL} height={WELL * fill.capacity} className="fill-well" />
      <FillIn order={order} active={fillIn}>
        <rect x={FRAME} y={FRAME} width={WELL} height={WELL * fill.weights} className="fill-weights" />
        <rect x={FRAME} y={FRAME + WELL * fill.weights} width={WELL} height={WELL * fill.context} className="fill-context" />
      </FillIn>
      {fill.reserved > 0 && (
        <rect
          x={FRAME}
          y={FRAME + WELL * (fill.capacity - fill.reserved)}
          width={WELL}
          height={WELL * fill.reserved}
          fill={`url(#${hatch})`}
        />
      )}
      {filled > 0 && filled < fill.capacity - fill.reserved && (
        <line x1={FRAME} x2={FRAME + WELL} y1={FRAME + WELL * filled} y2={FRAME + WELL * filled} strokeWidth={1} className="stroke-chip" />
      )}
    </g>
  );
}

function Chips({ grid, chips, hatch, order, fillIn }: { grid: Grid; chips: ChipFill[]; hatch: string; order: (i: number) => Order | undefined; fillIn: boolean }) {
  return chips.map((fill, i) => <Chip key={i} {...chipAt(grid, i)} fill={fill} hatch={hatch} order={order(i)} fillIn={fillIn} />);
}

/**
 * Board traces: 3px, 45-degree bends, behind the chips and never under text. The GPU's top pins are
 * left to the link from the model card.
 */
function Traces({ memoryEnd }: { memoryEnd: number }) {
  const end = memoryEnd - CHIP / 2;
  const pinX = pinAt;
  const top = gpuTop - PIN;
  const bottom = gpuTop + GPU + 12;
  const last = pinX(GPU_PINS - 1);
  const paths = [
    // A bus to each row of memory. The outer rows leave from the GPU's top and bottom pins.
    `M ${last} ${top} V ${rowCenter(0) + 12} L ${last + 12} ${rowCenter(0)} H ${end}`,
    `M ${GPU} ${rowCenter(1)} H ${end}`,
    `M ${GPU} ${rowCenter(2)} H ${end}`,
    `M ${last} ${bottom} V ${rowCenter(3) - 12} L ${last + 12} ${rowCenter(3)} H ${end}`,
    // Short traces from other pins to vias, as on a real board.
    `M ${pinX(2)} ${bottom} V ${GRID_TOP + GRID_HEIGHT - 14} L ${pinX(2) + 24} ${GRID_TOP + GRID_HEIGHT + 10} H ${pinX(2) + 68}`,
    `M ${pinX(4)} ${bottom} V ${GRID_TOP + GRID_HEIGHT - 36} L ${pinX(4) + 16} ${GRID_TOP + GRID_HEIGHT - 20} H ${GPU + 28}`,
  ];
  const vias: [number, number][] = [
    [pinX(2) + 68, GRID_TOP + GRID_HEIGHT + 10],
    [GPU + 28, GRID_TOP + GRID_HEIGHT - 20],
  ];
  return (
    <g fill="none" strokeWidth={TRACE} className="stroke-trace">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
      {vias.map(([cx, cy]) => (
        <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r={5} />
      ))}
    </g>
  );
}

/** System RAM sits on its own module, a board in the trace color with metal contacts. */
function RamModule({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const contacts = Array.from({ length: Math.floor((width - 24) / 12) }, (_, i) => x + 14 + i * 12);
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={8} className="fill-trace" />
      {contacts.map((cx) => (
        <rect key={cx} x={cx} y={y + height - 11} width={6} height={8} className="fill-metal" />
      ))}
    </g>
  );
}

/**
 * The link between VRAM and system RAM: across on wide screens, down on small ones. Slow: thicker
 * lines, with chevrons running toward RAM.
 */
function Link({ vertical, from, to, at, slow }: LinkLine & { slow: boolean }) {
  const spacing = 14;
  const reach = ((LINK_LINES - 1) / 2) * spacing + 14;
  const chevrons = [0.35, 0.6, 0.85].map((t) => from + CHIP / 2 + (to - from - CHIP / 2) * t);
  // Draw as if across, then turn: on a small screen the link runs down.
  const point = (along: number, across: number) => (vertical ? `${at + across},${along}` : `${along},${at + across}`);
  return (
    <g>
      <g strokeWidth={slow ? 6 : TRACE} className="stroke-metal">
        {Array.from({ length: LINK_LINES }, (_, i) => {
          const across = (i - (LINK_LINES - 1) / 2) * spacing;
          return <polyline key={i} points={`${point(from, across)} ${point(to, across)}`} />;
        })}
      </g>
      {slow && (
        <g fill="none" strokeWidth={5} strokeLinejoin="miter" className="stroke-silk">
          {/* They light up in turn toward RAM, a loop every 1.2 s. */}
          {chevrons.map((c, i) => (
            <polyline
              key={c}
              points={`${point(c - 12, -reach)} ${point(c + 12, 0)} ${point(c - 12, reach)}`}
              style={{ animationDelay: `${i * CHEVRON_STEP_MS}ms` }}
              className="motion-safe:animate-chevron"
            />
          ))}
        </g>
      )}
    </g>
  );
}

/**
 * Apple: a 3px line after the last chip the GPU may use. When that falls mid-column,
 * the line steps around the chips above it. In a wrapped pool it sits in its band, and a line
 * between two bands closes the first rather than opening the second.
 */
function GpuLimit({ grid, end, chips, size, text }: { grid: Grid; end: number; chips: number; size: number; text: string }) {
  const { band, column, rest } = limitSpot(chips, grid.columns);
  const x = grid.x;
  const bandTop = grid.y + band * grid.bandStep;
  const gapX = (c: number) => x + c * STEP - GAP / 2;
  // Under the pool's label it rises 14 past the chips; between bands, only into its half of the gap.
  const top = bandTop - (band > 0 ? 8 : 14);
  const bottom = bandTop + GRID_HEIGHT + 12;
  let d = `M ${gapX(column)} ${top} V ${bottom}`;
  if (rest > 1e-6) {
    const row = Math.floor(rest);
    const part = rest - row;
    const y = part < 1e-6 ? bandTop + row * STEP - GAP / 2 : bandTop + row * STEP + part * CHIP;
    d = `M ${gapX(column + 1)} ${top} V ${y} H ${gapX(column)} V ${bottom}`;
  }
  // Keep the label under the pool: Saira at 18px averages about 9.5px a character.
  const half = (text.length * 9.5 * (size / LABEL_SIZE)) / 2;
  const labelX = Math.min(Math.max(gapX(column), x + half), end - half);
  return (
    <g>
      <path d={d} fill="none" strokeWidth={3} className="stroke-silk" />
      <text x={labelX} y={bottom + 24} textAnchor="middle" style={{ fontSize: size }} className="fill-silk font-semibold">
        {text}
      </text>
    </g>
  );
}
