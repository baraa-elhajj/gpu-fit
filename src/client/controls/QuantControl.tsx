import { useEffect, useId, useRef, useState } from "react";
import type { ModelFile } from "../../shared/types.js";
import { formatGB } from "../../shared/units.js";
import type { Verdict } from "../../shared/verdict.js";
import { VERDICT_WORDS } from "../copy.js";
import { visibleFiles } from "../choices.js";
import { Mark } from "./Mark.js";
import { Panel } from "./Panel.js";

type QuantControlProps = {
  files?: ModelFile[];
  selected?: string;
  /** The verdict with this file at the chosen context. */
  verdictFor: (file: ModelFile) => Verdict | undefined;
  onChoose: (label: string) => void;
};

/** A radio group of the model's versions, each with the verdict it would get. */
export function QuantControl({ files, selected, verdictFor, onChoose }: QuantControlProps) {
  const [all, setAll] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const name = useId();
  const shown = files && (all ? files : visibleFiles(files, selected));
  const more = files && shown && shown.length < files.length;

  // The full list scrolls, so opening it brings the chosen version into view.
  useEffect(() => {
    if (all) group.current?.querySelector("input:checked")?.scrollIntoView?.({ block: "nearest" });
  }, [all]);
  return (
    <Panel
      title="Quantization"
      titleId={titleId}
      empty={!shown}
      aside={
        (more || all) && files && (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll(!all)}
            className="cursor-pointer rounded-sm text-[16px] font-medium underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white aria-expanded:font-semibold"
          >
            All {files.length} versions
          </button>
        )
      }
    >
      {shown && (
        // Open, the full list shows two and a half rows and scrolls: the board keeps most of its size,
        // and the cut-off row shows there's more. The padding leaves room for focus rings.
        <div
          ref={group}
          role="radiogroup"
          aria-labelledby={titleId}
          className={`-m-1.5 grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5 p-1.5 ${all ? "max-h-[208px] overflow-y-auto" : ""}`}
        >
          {shown.map((file) => {
            const result = verdictFor(file);
            const label = `${file.label}, ${formatGB(file.bytes)} GB${result ? `, ${VERDICT_WORDS[result.answer]}` : ""}`;
            return (
              <label
                key={file.label}
                title={file.path}
                className="relative flex cursor-pointer flex-col items-center gap-1 rounded-md px-2 pt-1.5 pb-2 hover:bg-white/6 has-checked:bg-well has-checked:ring-2 has-checked:ring-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-white"
              >
                <input
                  type="radio"
                  name={name}
                  value={file.label}
                  checked={file.label === selected}
                  onChange={() => onChoose(file.label)}
                  aria-label={label}
                  className="sr-only"
                />
                <span aria-hidden className="max-w-full text-center text-[17px] font-semibold wrap-anywhere">
                  {file.label}
                </span>
                <span aria-hidden className="text-[14px] font-[450] text-white/70">
                  {formatGB(file.bytes)} GB
                </span>
                {result && <Mark answer={result.answer} />}
              </label>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
