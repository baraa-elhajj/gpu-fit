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
const OVERFLOW_GAP = 48;
const TRACE = 3;

const gridWidth = (columns: number) => Math.max(0, columns * STEP - GAP);
const rowCenter = (row: number) => GRID_TOP + row * STEP + CHIP / 2;
const gpuTop = GRID_TOP + (GRID_HEIGHT - GPU) / 2;

/** Where each part of the board goes, before any shrinking. */
export function boardGeometry(hardware: Hardware, layout: BoardLayout) {
  const memoryX = GPU + GPU_GAP;
  const [first, second] = layout.regions;
  const firstEnd = memoryX + gridWidth(first!.columns);
  if (hardware.kind === "apple") {
    return { kind: "apple", memoryX, firstEnd, width: firstEnd, height: GRID_TOP + GRID_HEIGHT + 44 } as const;
  }
  const moduleX = firstEnd + LINK;
  const moduleWidth = gridWidth(second!.columns) + 2 * MODULE_PAD;
  return {
    kind: "nvidia",
    memoryX,
    firstEnd,
    moduleX,
    moduleWidth,
    width: moduleX + moduleWidth,
    height: GRID_TOP + GRID_HEIGHT + MODULE_PAD + 8,
  } as const;
}

export type BoardProps = {
  hardware: Hardware;
  layout: BoardLayout;
  state: BoardState;
  /** One sentence for screen readers. */
  label: string;
  scale: number;
};

/**
 * The circuit board, read left to right: the GPU, its memory, the link, system RAM,
 * then whatever has nowhere to go, running off the screen.
 */
export function Board({ hardware, layout, state, label, scale }: BoardProps) {
  const hatch = useId();
  const geometry = boardGeometry(hardware, layout);
  const [first, second] = layout.regions;
  const memoryEnd = geometry.firstEnd;
  const overflowX = geometry.width + OVERFLOW_GAP;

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
      </defs>

      <Traces memoryEnd={memoryEnd} />

      {geometry.kind === "nvidia" && (
        <>
          <RamModule x={geometry.moduleX} width={geometry.moduleWidth} />
          <Link from={memoryEnd - CHIP / 2} to={geometry.moduleX + FRAME} slow={state === "slow"} />
          <Label x={geometry.memoryX}>VRAM, {formatMemory(first!.bytes)} GB</Label>
          <Label x={geometry.moduleX}>System RAM, {formatMemory(second!.bytes)} GB</Label>
          <Chips x={geometry.moduleX + MODULE_PAD} chips={second!.chips} hatch={hatch} />
        </>
      )}
      {hardware.kind === "apple" && <Label x={geometry.memoryX}>Unified memory, {formatMemory(first!.bytes)} GB</Label>}

      <Gpu name={hardware.name} />
      <Chips x={geometry.memoryX} chips={first!.chips} hatch={hatch} />

      {hardware.kind === "apple" && layout.gpuLimitChips !== undefined && (
        <GpuLimit
          x={geometry.memoryX}
          end={memoryEnd}
          chips={layout.gpuLimitChips}
          text={`GPU limit, ${formatMemory(hardware.gpuLimit)} GB${hardware.source === "picked" ? " (estimated)" : ""}`}
        />
      )}

      {layout.overflow.map((fill, i) => (
        <OverflowChip key={i} x={overflowX + Math.floor(i / ROWS) * STEP} y={GRID_TOP + (i % ROWS) * STEP} fill={fill} />
      ))}
    </svg>
  );
}

function Label({ x, children }: { x: number; children: React.ReactNode }) {
  return (
    <text x={x} y={LABEL_Y} className="fill-silk text-[18px] font-semibold">
      {children}
    </text>
  );
}

function Gpu({ name }: { name: string }) {
  const pins = Array.from({ length: GPU_PINS }, (_, i) => 16 + (i * (GPU - 32)) / (GPU_PINS - 1));
  return (
    <g transform={`translate(0 ${gpuTop})`}>
      {pins.map((x) => (
        <g key={x} className="fill-metal">
          <rect x={x - 3} y={-12} width={6} height={14} />
          <rect x={x - 3} y={GPU - 2} width={6} height={14} />
        </g>
      ))}
      <rect width={GPU} height={GPU} rx={8} className="fill-chip" />
      <rect x={12} y={12} width={GPU - 24} height={GPU - 24} rx={4} fill="none" strokeWidth={2} className="stroke-well" />
      <foreignObject x={12} y={12} width={GPU - 24} height={GPU - 24}>
        <div className="flex h-full items-center justify-center px-3 text-center text-[19px] leading-tight font-bold text-white">
          {name}
        </div>
      </foreignObject>
    </g>
  );
}

/** One memory chip: a dark package with metal pads, and a well that fills top to bottom. */
function Chip({ x, y, fill, hatch }: { x: number; y: number; fill: ChipFill; hatch: string }) {
  const filled = fill.weights + fill.context;
  return (
    <g transform={`translate(${x} ${y})`}>
      {[10, 28, 46].map((padX) => (
        <g key={padX} className="fill-metal">
          <rect x={padX} y={-4} width={10} height={6} />
          <rect x={padX} y={CHIP - 2} width={10} height={6} />
        </g>
      ))}
      <rect width={CHIP} height={CHIP} rx={5} className="fill-chip" />
      <rect x={FRAME} y={FRAME} width={WELL} height={WELL * fill.capacity} className="fill-well" />
      <rect x={FRAME} y={FRAME} width={WELL} height={WELL * fill.weights} className="fill-weights" />
      <rect x={FRAME} y={FRAME + WELL * fill.weights} width={WELL} height={WELL * fill.context} className="fill-context" />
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

function Chips({ x, chips, hatch }: { x: number; chips: ChipFill[]; hatch: string }) {
  return chips.map((fill, i) => (
    <Chip key={i} x={x + Math.floor(i / ROWS) * STEP} y={GRID_TOP + (i % ROWS) * STEP} fill={fill} hatch={hatch} />
  ));
}

/** Memory with nowhere to go: a dashed outline holding what doesn't fit. */
function OverflowChip({ x, y, fill }: { x: number; y: number; fill: ChipFill }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={1} y={1} width={CHIP - 2} height={CHIP - 2} rx={5} fill="none" strokeWidth={2} strokeDasharray="7 5" className="stroke-silk" />
      <rect x={FRAME} y={FRAME} width={WELL} height={WELL * fill.weights} className="fill-weights" />
      <rect x={FRAME} y={FRAME + WELL * fill.weights} width={WELL} height={WELL * fill.context} className="fill-context" />
    </g>
  );
}

/** Board traces: 3px, 45-degree bends, behind the chips and never under text. */
function Traces({ memoryEnd }: { memoryEnd: number }) {
  const end = memoryEnd - CHIP / 2;
  const pinX = (i: number) => 16 + (i * (GPU - 32)) / (GPU_PINS - 1);
  const top = gpuTop - 12;
  const bottom = gpuTop + GPU + 12;
  const last = pinX(GPU_PINS - 1);
  const paths = [
    // A bus to each row of memory. The outer rows leave from the GPU's top and bottom pins.
    `M ${last} ${top} V ${rowCenter(0) + 12} L ${last + 12} ${rowCenter(0)} H ${end}`,
    `M ${GPU} ${rowCenter(1)} H ${end}`,
    `M ${GPU} ${rowCenter(2)} H ${end}`,
    `M ${last} ${bottom} V ${rowCenter(3) - 12} L ${last + 12} ${rowCenter(3)} H ${end}`,
    // Short traces from other pins to vias, as on a real board.
    `M ${pinX(2)} ${top} V ${GRID_TOP + 14} L ${pinX(2) + 24} ${GRID_TOP - 10} H ${pinX(2) + 68}`,
    `M ${pinX(4)} ${top} V ${GRID_TOP + 36} L ${pinX(4) + 16} ${GRID_TOP + 20} H ${GPU + 28}`,
    `M ${pinX(2)} ${bottom} V ${GRID_TOP + GRID_HEIGHT - 14} L ${pinX(2) + 24} ${GRID_TOP + GRID_HEIGHT + 10} H ${pinX(2) + 68}`,
    `M ${pinX(4)} ${bottom} V ${GRID_TOP + GRID_HEIGHT - 36} L ${pinX(4) + 16} ${GRID_TOP + GRID_HEIGHT - 20} H ${GPU + 28}`,
  ];
  const vias: [number, number][] = [
    [pinX(2) + 68, GRID_TOP - 10],
    [GPU + 28, GRID_TOP + 20],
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
function RamModule({ x, width }: { x: number; width: number }) {
  const y = GRID_TOP - MODULE_PAD;
  const height = GRID_HEIGHT + 2 * MODULE_PAD;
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

/** The link between VRAM and system RAM. Slow: thicker lines, with chevrons running toward RAM. */
function Link({ from, to, slow }: { from: number; to: number; slow: boolean }) {
  const middle = GRID_TOP + GRID_HEIGHT / 2;
  const spacing = 14;
  const reach = ((LINK_LINES - 1) / 2) * spacing + 14;
  const chevrons = [0.35, 0.6, 0.85].map((at) => from + CHIP / 2 + (to - from - CHIP / 2) * at);
  return (
    <g>
      <g strokeWidth={slow ? 6 : TRACE} className="stroke-metal">
        {Array.from({ length: LINK_LINES }, (_, i) => {
          const y = middle + (i - (LINK_LINES - 1) / 2) * spacing;
          return <line key={i} x1={from} x2={to} y1={y} y2={y} />;
        })}
      </g>
      {slow && (
        <g fill="none" strokeWidth={5} strokeLinejoin="miter" className="stroke-silk">
          {chevrons.map((x) => (
            <polyline key={x} points={`${x - 12},${middle - reach} ${x + 12},${middle} ${x - 12},${middle + reach}`} />
          ))}
        </g>
      )}
    </g>
  );
}

/**
 * Apple: a 3px line after the last chip the GPU may use. When that falls mid-column,
 * the line steps around the chips above it.
 */
function GpuLimit({ x, end, chips, text }: { x: number; end: number; chips: number; text: string }) {
  const column = Math.floor(chips / ROWS + 1e-9);
  const rest = chips - column * ROWS;
  const gapX = (c: number) => x + c * STEP - GAP / 2;
  const top = GRID_TOP - 14;
  const bottom = GRID_TOP + GRID_HEIGHT + 12;
  let d = `M ${gapX(column)} ${top} V ${bottom}`;
  if (rest > 1e-6) {
    const row = Math.floor(rest);
    const part = rest - row;
    const y = part < 1e-6 ? GRID_TOP + row * STEP - GAP / 2 : GRID_TOP + row * STEP + part * CHIP;
    d = `M ${gapX(column + 1)} ${top} V ${y} H ${gapX(column)} V ${bottom}`;
  }
  // Keep the label under the pool: Saira at 18px averages about 9.5px a character.
  const half = (text.length * 9.5) / 2;
  const labelX = Math.min(Math.max(gapX(column), x + half), end - half);
  return (
    <g>
      <path d={d} fill="none" strokeWidth={3} className="stroke-silk" />
      <text x={labelX} y={bottom + 24} textAnchor="middle" className="fill-silk text-[18px] font-semibold">
        {text}
      </text>
    </g>
  );
}
