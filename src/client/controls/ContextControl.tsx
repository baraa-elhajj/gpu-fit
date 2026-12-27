import { useId } from "react";
import { formatTokens } from "../../shared/context.js";
import type { Model } from "../../shared/types.js";
import { formatGB } from "../../shared/units.js";
import type { Verdict } from "../../shared/verdict.js";
import { VERDICT_WORDS } from "../copy.js";
import { Mark } from "./Mark.js";
import { Panel } from "./Panel.js";

type Stop = Model["context"][number];

type ContextControlProps = {
  stops?: Stop[];
  selected?: number;
  /** The verdict with the chosen file at this context length. */
  verdictFor: (stop: Stop) => Verdict | undefined;
  onChoose: (tokens: number) => void;
};

function stopLabel(stop: Stop, result: Verdict | undefined): string {
  return `${formatTokens(stop.tokens)} tokens, ${formatGB(stop.bytes)} GB${result ? `, ${VERDICT_WORDS[result.answer]}` : ""}`;
}

/** A slider over the model's context stops, with each stop's verdict under it. */
export function ContextControl({ stops, selected, verdictFor, onChoose }: ContextControlProps) {
  const titleId = useId();
  const index = stops ? Math.max(0, stops.findIndex((stop) => stop.tokens === selected)) : 0;
  const current = stops?.[index];
  const last = Math.max(1, (stops?.length ?? 1) - 1);
  return (
    <Panel
      title="Context length"
      titleId={titleId}
      empty={!current}
      aside={current && <span className="text-[16px] font-medium">{formatTokens(current.tokens)} tokens</span>}
    >
      {stops && current && (
        <>
          <input
            type="range"
            min={0}
            max={stops.length - 1}
            step={1}
            value={index}
            onChange={(event) => onChoose(stops[Number(event.target.value)]!.tokens)}
            aria-labelledby={titleId}
            aria-valuetext={stopLabel(current, verdictFor(current))}
            className="block h-7 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-well [&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-well [&::-webkit-slider-thumb]:-mt-[7px] [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white focus-visible:[&::-moz-range-thumb]:outline-3 focus-visible:[&::-moz-range-thumb]:outline-offset-2 focus-visible:[&::-moz-range-thumb]:outline-white focus-visible:[&::-webkit-slider-thumb]:outline-3 focus-visible:[&::-webkit-slider-thumb]:outline-offset-2 focus-visible:[&::-webkit-slider-thumb]:outline-white"
          />
          {/* Stop labels sit under the thumb's centers, which run from half a thumb (10px) in at each end. */}
          <ol aria-label="Context stops" className="relative mx-2.5 h-[42px]">
            {stops.map((stop, i) => {
              const result = verdictFor(stop);
              return (
                <li
                  key={stop.tokens}
                  onClick={() => onChoose(stop.tokens)}
                  style={{ left: `${(i / last) * 100}%` }}
                  className="absolute top-0 flex w-11 -translate-x-1/2 cursor-pointer flex-col items-center gap-1"
                >
                  <span aria-hidden className={`text-[16px] max-wide:text-[14px] ${stop.tokens === current.tokens ? "font-bold" : "font-medium text-white/75"}`}>
                    {formatTokens(stop.tokens)}
                  </span>
                  <span className="sr-only">{stopLabel(stop, result)}</span>
                  {result && <Mark answer={result.answer} />}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </Panel>
  );
}
