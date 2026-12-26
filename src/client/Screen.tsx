import { useRef } from "react";
import type { Hardware } from "../shared/types.js";
import { legendGB } from "../shared/units.js";
import { verdict } from "../shared/verdict.js";
import { Board, boardGeometry } from "./board/Board.js";
import { boardLayout, type BoardLayout } from "./board/layout.js";
import { answerText, contextLabel, formatMemory, hardwareLabel } from "./copy.js";
import { stateColors, type BoardState } from "./theme.js";
import { useSize } from "./useSize.js";

export type CheckedModel = {
  name: string;
  /** The chosen file's size in bytes. */
  weights: number;
  /** Context memory in bytes at the chosen context length. */
  context: number;
  tokens: number;
};

export type ScreenProps = {
  hardware: Hardware;
  /** The model being read, before its numbers arrive. */
  reading?: string;
  model?: CheckedModel;
};

/** The whole page: the question and answer, the legend, and the board in the verdict's color. */
export function Screen({ hardware, reading, model }: ScreenProps) {
  const result = model && verdict(hardware, model.weights, model.context);
  const state: BoardState = result?.answer ?? "idle";
  const layout = boardLayout(hardware, model?.weights, model?.context);
  const { answer, detail } = answerText(hardware, result ?? (reading ? "reading" : "idle"));

  return (
    <div style={stateColors(state)} className="h-screen overflow-hidden bg-mask text-silk">
      <main className="grid h-full grid-rows-[minmax(192px,auto)_minmax(0,1fr)] gap-5 px-14 py-11">
        <header className="flex items-start justify-between gap-12">
          <div className="min-w-0">
            <h1 className="text-[34px] leading-tight font-[450]">
              Can {hardware.source === "detected" ? "my" : "the"} <strong className="font-bold">{hardwareLabel(hardware)}</strong> run{" "}
              {model || reading ? (
                <strong className="font-bold">{model?.name ?? reading}</strong>
              ) : (
                <span className="inline-block w-[7em] border-b-[3px] border-current align-baseline" aria-label="a model" />
              )}
              ?
            </h1>
            <div aria-live="polite">
              <p className="mt-4 text-[74px] leading-none font-extrabold font-stretch-125%">{answer}</p>
              <p className="mt-3 text-2xl font-medium">{detail}</p>
            </div>
          </div>
          <Legend model={model} layout={layout} />
        </header>
        <FitBoard hardware={hardware} layout={layout} state={state} label={boardLabel(hardware, model, answer, detail)} />
      </main>
    </div>
  );
}

function Legend({ model, layout }: { model?: CheckedModel; layout: BoardLayout }) {
  const parts = model && legendGB(model.weights, model.context);
  return (
    <div className="w-[360px] shrink-0 pt-2">
      {model && parts && (
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[19px] font-medium">
          <dt className="flex items-center gap-3">
            <span className="size-4 rounded-[3px] border-2 border-chip bg-weights" />
            Model weights
          </dt>
          <dd className="text-right">{parts.weights} GB</dd>
          <dt className="flex items-center gap-3">
            <span className="size-4 rounded-[3px] border-2 border-chip bg-context" />
            {contextLabel(model.tokens)}
          </dt>
          <dd className="text-right">{parts.context} GB</dd>
          <div className="col-span-2 mt-1 grid grid-cols-subgrid border-t-2 border-current pt-1.5 font-bold">
            <dt className="pl-7">Needs</dt>
            <dd className="text-right">{parts.need} GB</dd>
          </div>
        </dl>
      )}
      <p className="mt-3 text-[14px] font-[450]">
        1 chip = {formatMemory(layout.unit)} GB. Hatched chips stay free.
      </p>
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

function boardLabel(hardware: Hardware, model: CheckedModel | undefined, answer: string, detail: string): string {
  const memory = hardware.kind === "nvidia" ? "VRAM" : "unified memory";
  if (!model) return `Circuit board with the ${hardware.name}'s ${memory} drawn as empty chips.`;
  return `Circuit board showing ${model.name} in the ${hardware.name}'s ${memory}: ${answer} ${detail}`;
}
