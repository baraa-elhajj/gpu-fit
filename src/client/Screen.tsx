import { useRef, type ReactNode } from "react";
import type { Hardware } from "../shared/types.js";
import { legendGB } from "../shared/units.js";
import { Board, boardGeometry } from "./board/Board.js";
import type { BoardLayout } from "./board/layout.js";
import { contextLabel, formatMemory } from "./copy.js";
import { stateColors, type BoardState } from "./theme.js";
import { useSize } from "./useSize.js";

export type ScreenProps = {
  state: BoardState;
  /** The question, with the hardware and model pickers in it. */
  question: ReactNode;
  answer: string;
  detail: ReactNode;
  /** An extra line under the detail: the VRAM-in-use warning. */
  notice?: string;
  /** The checked model's numbers, for the legend. */
  legend?: { weights: number; context: number; tokens: number };
  /** No board without hardware: no GPU found and none picked yet. */
  board?: { hardware: Hardware; layout: BoardLayout; label: string };
  /** What takes the board's place when there's none. */
  noBoard?: ReactNode;
  controls: ReactNode;
};

/** The page's layout: question and answer with the legend, the board in the verdict's color, then the controls. */
export function Screen({ state, question, answer, detail, notice, legend, board, noBoard, controls }: ScreenProps) {
  return (
    <div style={stateColors(state)} className="h-screen overflow-hidden bg-mask text-silk">
      <main className="grid h-full grid-rows-[minmax(192px,auto)_minmax(0,1fr)_auto] gap-5 px-14 py-11">
        <header className="flex items-start justify-between gap-12">
          <div className="min-w-0">
            <h1 className="text-[34px] leading-tight font-[450]">{question}</h1>
            <div aria-live="polite">
              <p className="mt-4 text-[74px] leading-none font-extrabold font-stretch-125%">{answer}</p>
              <p className="mt-3 text-2xl font-medium">{detail}</p>
              {notice && <p className="mt-1.5 text-[19px] font-semibold">{notice}</p>}
            </div>
          </div>
          <Legend legend={legend} unit={board?.layout.unit} />
        </header>
        {board ? <FitBoard {...board} state={state} /> : <div className="min-h-0">{noBoard}</div>}
        {controls}
      </main>
    </div>
  );
}

function Legend({ legend, unit }: { legend: ScreenProps["legend"]; unit?: number }) {
  const parts = legend && legendGB(legend.weights, legend.context);
  return (
    <div className="w-[360px] shrink-0 pt-2">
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
      {unit !== undefined && <p className="mt-3 text-[14px] font-[450]">1 chip = {formatMemory(unit)} GB. Hatched chips stay free.</p>}
    </div>
  );
}

/** The board at its natural size, shrunk to fit the space it has. */
function FitBoard(props: { hardware: Hardware; layout: BoardLayout; state: BoardState; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const natural = boardGeometry(props.hardware, props.layout);
  const scale = size.width ? Math.min(1, size.width / natural.width, size.height / natural.height) : 0;
  return (
    <div ref={box} className="flex min-h-0 min-w-0 items-center">
      {scale > 0 && <Board {...props} scale={scale} />}
    </div>
  );
}
