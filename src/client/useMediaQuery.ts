import { useSyncExternalStore } from "react";

/** The PRD's small-screen layout, below 900px. Matches Tailwind's `max-wide:` classes. */
export const SMALL_SCREEN = "(width < 900px)";

/** Whether a media query matches, following changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
  );
}
