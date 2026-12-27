import type { CSSProperties } from "react";

export type BoardState = "idle" | "yes" | "slow" | "no";

/** Real circuit boards come in blue, green, yellow and red, so the board's color is the verdict. */
export const STATES: Record<BoardState, { mask: string; trace: string; silk: string; metal: string }> = {
  idle: { mask: "#1B3F8B", trace: "#2A52A6", silk: "#FFFFFF", metal: "#E3B75F" },
  yes: { mask: "#0B6B43", trace: "#168257", silk: "#FFFFFF", metal: "#E3B75F" },
  slow: { mask: "#F0BC1E", trace: "#DFA90C", silk: "#17130A", metal: "#F3F1EA" },
  no: { mask: "#A91D22", trace: "#BF3035", silk: "#FFFFFF", metal: "#E3B75F" },
};

/** The state's colors as the CSS variables behind Tailwind's mask, trace, silk and metal classes. */
export function stateColors(state: BoardState): CSSProperties {
  const colors = STATES[state];
  return {
    "--color-mask": colors.mask,
    "--color-trace": colors.trace,
    "--color-silk": colors.silk,
    "--color-metal": colors.metal,
  } as CSSProperties;
}
