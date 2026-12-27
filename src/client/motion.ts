import { useCallback, useLayoutEffect, useReducer, useRef, useState, type Dispatch } from "react";
import { flushSync } from "react-dom";
import { boardStateOf, reducer, type Action, type State } from "./state.js";

const SPREAD_MS = 450;

export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The check's state, where an action that changes the verdict spreads the new board color as a
 * circle from the last filled chip (450 ms, ease-out). The page changes instantly with reduced
 * motion, or where the browser has no view transitions.
 */
export function useCheck(initial: State): [State, Dispatch<Action>] {
  const [state, apply] = useReducer(reducer, initial);
  // The state as of the last action, so the next one can tell whether the verdict changes.
  const latest = useRef(state);
  // Actions waiting for a transition's update: they run with it, in order.
  const waiting = useRef<Action[] | null>(null);

  const dispatch = useCallback((action: Action) => {
    if (waiting.current) {
      waiting.current.push(action);
      return;
    }
    const before = boardStateOf(latest.current);
    latest.current = reducer(latest.current, action);
    if (boardStateOf(latest.current) === before || reducedMotion() || !document.startViewTransition) {
      apply(action);
      return;
    }
    waiting.current = [action];
    const transition = document.startViewTransition(() => {
      const actions = waiting.current ?? [];
      waiting.current = null;
      for (const later of actions.slice(1)) latest.current = reducer(latest.current, later);
      flushSync(() => actions.forEach(apply));
    });
    transition.ready.then(spread, () => {});
  }, []);

  return [state, dispatch];
}

/** The new page shows through a circle growing from the last filled chip, over the old one. */
function spread() {
  const chip = document.querySelector("[data-last-filled]")?.getBoundingClientRect();
  const x = chip ? chip.left + chip.width / 2 : innerWidth / 2;
  const y = chip ? chip.top + chip.height / 2 : innerHeight / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  // Script animations override the browser's default cross-fade on these snapshots, including its
  // plus-lighter blending, which would add the two pages' colors inside the circle.
  const still = { opacity: [1, 1], mixBlendMode: ["normal", "normal"] };
  root.animate(
    { ...still, clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: SPREAD_MS, easing: "ease-out", pseudoElement: "::view-transition-new(root)" },
  );
  root.animate(still, { duration: SPREAD_MS, pseudoElement: "::view-transition-old(root)" });
}

/** True for `ms` after `value` changes to something defined, but not on the first render. */
export function useJustChanged(value: unknown, ms: number): boolean {
  const [active, setActive] = useState(false);
  const previous = useRef(value);
  // Before paint, so what animates never shows in its final state first.
  useLayoutEffect(() => {
    if (value === previous.current) return;
    previous.current = value;
    setActive(value !== undefined);
    if (value === undefined) return;
    const timer = setTimeout(() => setActive(false), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return active;
}
