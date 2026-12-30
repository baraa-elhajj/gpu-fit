import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Hardware } from "../shared/types.js";
import { legendGB } from "../shared/units.js";
import { Board, boardGeometry, labelSizeFor, LINK_PINS, ModelLink, PIN, type LinkStatus } from "./board/Board.js";
import type { BoardLayout } from "./board/layout.js";
import { chipTip, contextLabel } from "./copy.js";
import { RamLabel, type RamSetting } from "./controls/RamLabel.js";
import { stateColors, type BoardState } from "./theme.js";
import { SMALL_SCREEN, useMediaQuery } from "./useMediaQuery.js";
import { useSize } from "./useSize.js";

type ChipAction = { label: string; onClick: () => void };

export type BoardInput = {
  hardware: Hardware;
  layout: BoardLayout;
  label: string;
  /** A model just loaded: chips fill in order. */
  fillIn?: boolean;
  /** A header is being read. */
  sweep?: boolean;
  /** NVIDIA: the system RAM, which its label on the board edits. */
  ram?: RamSetting;
  /** The GPU chip is a button: it opens the hardware picker. */
  gpu: ChipAction;
  /** Under the GPU's name: "This computer" for detected hardware. */
  gpuNote?: string;
  /** The wire from the model card down to the GPU chip: what it shows, and whether a model is in the card. */
  link: { status: LinkStatus; plugged: boolean };
};

export type ScreenProps = {
  state: BoardState;
  /** For screen readers only: "Can my RTX 4060 Ti 16 GB run Qwen3 32B?" */
  question: string;
  /** The model card, and its element, which the wire to the GPU starts from. */
  card: ReactNode;
  cardRef: RefObject<HTMLElement | null>;
  answer: string;
  /** The answer is still coming: three dots after it appear one by one. */
  loading?: boolean;
  detail: ReactNode;
  /** The checked model's numbers, for the legend. */
  legend?: { weights: number; context: number; tokens: number };
  /** No board without hardware: no GPU found and none picked yet. */
  board?: BoardInput;
  /** What takes the board's place when there's none. */
  noBoard?: ReactNode;
  /** The quantization and context panels: the legend goes above the context one. */
  controls: { quant: ReactNode; context: ReactNode };
};

/**
 * The page's layout: the model card with the answer beside it, the board in the verdict's color with a
 * wire from the card down into the GPU chip, then the controls, the legend above the context panel. It
 * fills the window. When the board has room to spare, it moves a third of it right and half of it down,
 * and the header moves with it, so the card stays above the GPU. Below 900px it scrolls instead: the answer,
 * then the card right above the board; RAM under VRAM, controls stacked.
 */
export function Screen({ state, question, card, cardRef, answer, loading, detail, legend, board, noBoard, controls }: ScreenProps) {
  // How far the board has moved into its spare room: the header starts there too.
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  return (
    <div
      style={stateColors(state)}
      className="h-screen overflow-hidden bg-mask text-silk max-wide:h-auto max-wide:min-h-screen max-wide:overflow-x-clip max-wide:overflow-y-visible"
    >
      <main className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-5 px-14 py-11 max-wide:h-auto max-wide:grid-rows-none max-wide:px-5 max-wide:py-6">
        {/* Moved down with `top`, which leaves the rows' sizes, and so the board's scale, as they are. */}
        <header
          style={{ paddingLeft: offset.x, top: offset.y }}
          className="relative flex items-center gap-10 max-wide:flex-col max-wide:items-stretch max-wide:gap-4"
        >
          <h1 className="sr-only">{question}</h1>
          {card}
          {/* Nothing before a model is picked; a small line while it's read; then the verdict. */}
          <div aria-live="polite" className="max-w-[460px] min-w-0">
            {loading ? (
              <p className="text-[18px] font-semibold">
                {answer}
                <span aria-hidden className="motion-safe:animate-dots">
                  ...
                </span>
              </p>
            ) : (
              answer && (
                <>
                  <p className="text-[30px] leading-tight font-extrabold font-stretch-125% max-wide:text-[26px]">{answer}</p>
                  <p className="mt-1 text-[19px] font-medium max-wide:text-[17px]">{detail}</p>
                </>
              )
            )}
          </div>
        </header>
        {board ? <FitBoard {...board} state={state} cardRef={cardRef} onOffset={setOffset} /> : <div className="min-h-0">{noBoard}</div>}
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-end gap-5 max-wide:grid-cols-1 max-wide:gap-3">
          {controls.quant}
          <div className="flex min-w-0 flex-col gap-4 max-wide:gap-3">
            <Legend legend={legend} />
            {controls.context}
          </div>
        </div>
      </main>
    </div>
  );
}

/**
 * Model weights, context and what they need, lined up with the context panel's text under it. Before a
 * model loads it keeps its room, invisible, so the board doesn't move when the numbers come; a small
 * screen scrolls, so there it takes none.
 */
function Legend({ legend }: { legend: ScreenProps["legend"] }) {
  const parts = legend ? legendGB(legend.weights, legend.context) : { weights: "0.0", context: "0.0", need: "0.0" };
  return (
    <dl
      aria-hidden={legend ? undefined : true}
      className={`grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 px-5 text-[19px] font-medium ${legend ? "" : "invisible max-wide:hidden"}`}
    >
      <dt className="flex items-center gap-3">
        <span className="size-4 rounded-[3px] border-2 border-chip bg-weights" />
        Model weights
      </dt>
      <dd className="text-right">{parts.weights} GB</dd>
      <dt className="flex items-center gap-3">
        <span className="size-4 rounded-[3px] border-2 border-chip bg-context" />
        {contextLabel(legend?.tokens ?? 8192)}
      </dt>
      <dd className="text-right">{parts.context} GB</dd>
      <div className="col-span-2 mt-1 grid grid-cols-subgrid border-t-2 border-current pt-1.5 font-bold">
        <dt className="pl-7">Needs</dt>
        <dd className="text-right">{parts.need} GB</dd>
      </div>
    </dl>
  );
}

type Offset = { x: number; y: number };

type FitBoardProps = BoardInput & {
  state: BoardState;
  cardRef: RefObject<HTMLElement | null>;
  /** How far the board has moved into its spare room, for the header to move with it. */
  onOffset: (offset: Offset) => void;
};

/**
 * The board at its natural size, shrunk to fit the space it has: width and height, or only width on a
 * small screen, which scrolls. Of the room it leaves, a third goes before the board across and half
 * above it (none on a small screen), and the rest after it.
 */
function FitBoard({ ram, gpu, gpuNote, link, cardRef, onOffset, ...props }: FitBoardProps) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const small = useMediaQuery(SMALL_SCREEN);
  const natural = boardGeometry(props.hardware, props.layout, small);
  const fit = small ? size.width / natural.width : Math.min(size.width / natural.width, size.height / natural.height);
  const scale = size.width ? Math.min(1, fit) : 0;
  // A small screen's board starts at the top left, like the card above it.
  const spare = (room: number, used: number, part: number) => (small || !scale ? 0 : Math.max(0, Math.floor((room - used * scale) * part)));
  const x = spare(size.width, natural.width, 1 / 3);
  const y = spare(size.height, natural.height, 1 / 2);
  useLayoutEffect(() => onOffset({ x, y }), [x, y, onOffset]);
  useLayoutEffect(() => () => onOffset({ x: 0, y: 0 }), [onOffset]);
  return (
    <div ref={box} className="flex min-h-0 min-w-0 items-start max-wide:block">
      {scale > 0 && (
        // The board's own box, for the wire, the GPU's button and the RAM label laid over it.
        <div ref={frame} style={{ marginLeft: x, marginTop: y }} className="relative shrink-0">
          <Board {...props} scale={scale} vertical={small} ramEditable={ram !== undefined} gpuNote={gpuNote} />
          <Wire {...link} from={cardRef} frame={frame} gpu={natural.gpu} scale={scale} />
          <ChipButton box={natural.gpu} scale={scale} {...gpu} />
          {ram && <RamLabel frame={frame} fontSize={labelSizeFor(scale) * scale} setting={ram} />}
        </div>
      )}
      <ChipTip box={box} unit={props.layout.unit} />
    </div>
  );
}

type Box = { x: number; y: number; width: number; height: number };

/** A chip on the board as a button, laid over it: the board is one image and can't hold a control. */
function ChipButton({ box, scale, label, onClick }: ChipAction & { box: Box; scale: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onClick}
      style={{ left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale, borderRadius: 8 * scale }}
      className="absolute cursor-pointer outline-offset-4 hover:outline-2 hover:outline-silk/60 focus-visible:outline-3 focus-visible:outline-silk"
    />
  );
}

type WireProps = BoardInput["link"] & { from: RefObject<HTMLElement | null>; frame: RefObject<HTMLElement | null>; gpu: Box; scale: number };

/**
 * The link from the model card, which is above the board, down into the GPU's top pins. It's drawn in
 * board units from the card's bottom edge, measured after every render: the board's scale, or the
 * header's height, may have moved one or the other.
 */
function Wire({ status, plugged, from, frame, gpu, scale }: WireProps) {
  const [rise, setRise] = useState<number>();
  useLayoutEffect(() => {
    const measure = () => {
      const card = from.current?.getBoundingClientRect();
      const board = frame.current?.getBoundingClientRect();
      const next = card && board ? Math.round(board.top - card.bottom) : undefined;
      setRise((last) => (last === next ? last : next));
    };
    measure();
    void document.fonts?.ready.then(measure);
  });
  if (rise === undefined || rise < 0) return null;
  const height = rise / scale + gpu.y;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${gpu.width} ${height}`}
      style={{ left: gpu.x * scale, top: -rise, width: gpu.width * scale, height: height * scale }}
      className="pointer-events-none absolute overflow-visible"
    >
      {/* The card's pins, under its bottom edge. */}
      {plugged && LINK_PINS.map((x) => <rect key={x} x={x - 3} y={-2} width={6} height={PIN + 2} className="fill-metal" />)}
      <ModelLink vertical from={PIN} to={height - PIN} across={LINK_PINS} status={status} />
    </svg>
  );
}

const TIP_GAP = 8;
const TIP_MARGIN = 8;

/**
 * "1 chip = 0.5 GB" over the chip under the pointer, and on a hatched chip what hatching means. A tap
 * shows it too, until the next tap elsewhere. It keeps its own state, so the board doesn't redraw.
 */
function ChipTip({ box, unit }: { box: RefObject<HTMLDivElement | null>; unit: number }) {
  const [chip, setChip] = useState<Element>();
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const board = box.current;
    if (!board) return;
    const chipAt = (event: Event) => (event.target instanceof Element ? (event.target.closest("[data-chip]") ?? undefined) : undefined);
    const over = (event: PointerEvent) => setChip(chipAt(event));
    const leave = (event: PointerEvent) => event.pointerType !== "touch" && setChip(undefined);
    const down = (event: PointerEvent) => !chipAt(event) && setChip(undefined);
    const hide = () => setChip(undefined);
    board.addEventListener("pointerover", over);
    board.addEventListener("pointerleave", leave);
    document.addEventListener("pointerdown", down);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      board.removeEventListener("pointerover", over);
      board.removeEventListener("pointerleave", leave);
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [box]);

  // Above the chip, or under it near the top of the window; kept inside the window's sides.
  useLayoutEffect(() => {
    const element = tip.current;
    if (!chip || !element) return;
    const rect = chip.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = element;
    const center = rect.left + rect.width / 2;
    const left = Math.min(Math.max(center - width / 2, TIP_MARGIN), window.innerWidth - TIP_MARGIN - width);
    const above = rect.top - TIP_GAP - height;
    element.style.left = `${left}px`;
    element.style.top = `${above >= TIP_MARGIN ? above : rect.bottom + TIP_GAP}px`;
  }, [chip]);

  if (!chip) return null;
  const [size, hatched] = chipTip(unit, chip.hasAttribute("data-hatched"));
  return (
    <div
      ref={tip}
      role="tooltip"
      className="pointer-events-none fixed top-0 left-0 z-40 rounded-md bg-chip px-3 py-2 text-[14px] leading-snug font-medium text-white shadow-lg"
    >
      <p className="font-semibold whitespace-nowrap">{size}</p>
      {hatched && <p className="whitespace-nowrap">{hatched}</p>}
    </div>
  );
}
