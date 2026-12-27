import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Hardware } from "../shared/types.js";
import { legendGB } from "../shared/units.js";
import { Board, boardGeometry, labelSizeFor } from "./board/Board.js";
import type { BoardLayout } from "./board/layout.js";
import { chipTip, contextLabel } from "./copy.js";
import { RamLabel, type RamSetting } from "./controls/RamLabel.js";
import { stateColors, type BoardState } from "./theme.js";
import { SMALL_SCREEN, useMediaQuery } from "./useMediaQuery.js";
import { useSize } from "./useSize.js";

type BoardInput = {
  hardware: Hardware;
  layout: BoardLayout;
  label: string;
  /** A model just loaded: chips fill in order. */
  fillIn?: boolean;
  /** A header is being read. */
  sweep?: boolean;
  /** NVIDIA: the system RAM, which its label on the board edits. */
  ram?: RamSetting;
};

export type ScreenProps = {
  state: BoardState;
  /** The question, with the hardware and model pickers in it. */
  question: ReactNode;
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
  controls: ReactNode;
};

/**
 * The page's layout: question and answer with the legend, the board in the verdict's color, then the
 * controls. It fills the window. Below 900px it scrolls instead: legend under the answer, RAM under
 * VRAM, controls stacked.
 */
export function Screen({ state, question, answer, loading, detail, legend, board, noBoard, controls }: ScreenProps) {
  return (
    <div
      style={stateColors(state)}
      className="h-screen overflow-hidden bg-mask text-silk max-wide:h-auto max-wide:min-h-screen max-wide:overflow-x-clip max-wide:overflow-y-visible"
    >
      <main className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(192px,auto)_minmax(0,1fr)_auto] gap-5 px-14 py-11 max-wide:h-auto max-wide:grid-rows-none max-wide:px-5 max-wide:py-6">
        <header className="flex items-start justify-between gap-12 max-wide:flex-col max-wide:gap-5">
          <div className="min-w-0 max-wide:w-full">
            {/* Small screens open the pickers under the whole question, so it anchors them. */}
            <h1 className="text-[34px] leading-tight font-[450] max-wide:relative max-wide:text-[22px]">{question}</h1>
            <div aria-live="polite">
              <p className="mt-4 text-[74px] leading-none font-extrabold font-stretch-125% max-wide:mt-3 max-wide:text-[40px]">
                {answer}
                {loading && (
                  <span aria-hidden className="motion-safe:animate-dots">
                    ...
                  </span>
                )}
              </p>
              {/* Keeps its line when empty, so the board doesn't move when the answer comes. */}
              <p className="mt-3 min-h-[1lh] text-2xl font-medium max-wide:mt-2 max-wide:text-[18px]">{detail}</p>
            </div>
          </div>
          <Legend legend={legend} />
        </header>
        {board ? <FitBoard {...board} state={state} /> : <div className="min-h-0">{noBoard}</div>}
        {controls}
      </main>
    </div>
  );
}

function Legend({ legend }: { legend: ScreenProps["legend"] }) {
  const parts = legend && legendGB(legend.weights, legend.context);
  return (
    <div className="w-[360px] shrink-0 pt-2 max-wide:w-full max-wide:max-w-[420px] max-wide:pt-0">
      {legend && parts && (
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[19px] font-medium">
          <dt className="flex items-center gap-3">
            <span className="size-4 rounded-[3px] border-2 border-chip bg-weights" />
            Model weights
          </dt>
          <dd className="text-right">{parts.weights} GB</dd>
          <dt className="flex items-center gap-3">
            <span className="size-4 rounded-[3px] border-2 border-chip bg-context" />
            {contextLabel(legend.tokens)}
          </dt>
          <dd className="text-right">{parts.context} GB</dd>
          <div className="col-span-2 mt-1 grid grid-cols-subgrid border-t-2 border-current pt-1.5 font-bold">
            <dt className="pl-7">Needs</dt>
            <dd className="text-right">{parts.need} GB</dd>
          </div>
        </dl>
      )}
    </div>
  );
}

/** The board at its natural size, shrunk to fit the space it has: width and height, or only width on a small screen, which scrolls. */
function FitBoard({ ram, ...props }: BoardInput & { state: BoardState }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const small = useMediaQuery(SMALL_SCREEN);
  const natural = boardGeometry(props.hardware, props.layout, small);
  const fit = small ? size.width / natural.width : Math.min(size.width / natural.width, size.height / natural.height);
  const scale = size.width ? Math.min(1, fit) : 0;
  return (
    <div ref={box} className="flex min-h-0 min-w-0 items-center max-wide:block">
      {scale > 0 && (
        // The board's own box, for the RAM label to sit on the board's.
        <div ref={frame} className="relative shrink-0">
          <Board {...props} scale={scale} vertical={small} ramEditable={ram !== undefined} />
          {ram && <RamLabel frame={frame} fontSize={labelSizeFor(scale) * scale} setting={ram} />}
        </div>
      )}
      <ChipTip box={box} unit={props.layout.unit} />
    </div>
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
