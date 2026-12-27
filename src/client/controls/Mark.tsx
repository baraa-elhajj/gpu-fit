import type { Verdict } from "../../shared/verdict.js";

/**
 * A verdict mark, told apart by size as well as color: yes is a full bar,
 * slow half a bar, no a dot. Decorative: the option it sits on carries the words.
 */
export function Mark({ answer }: { answer: Verdict["answer"] }) {
  const shape = {
    yes: "h-1.5 w-full rounded-full bg-mark-yes",
    slow: "h-1.5 w-1/2 rounded-full bg-mark-slow",
    no: "size-1.5 rounded-full bg-mark-no",
  }[answer];
  return (
    <span aria-hidden className="flex h-1.5 w-full justify-center">
      <span className={shape} />
    </span>
  );
}
