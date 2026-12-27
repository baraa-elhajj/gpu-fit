// Runs in the page (Playwright serializes it), so it must not use anything from outside itself.

export type TextProblem = { problem: string; text: string; other?: string };

/**
 * Every piece of visible text that is clipped (cut by a box that hides overflow, cut off with an
 * ellipsis, or off the page) or overlaps other text in its layer. Screen-reader-only text is skipped.
 */
export function textProblems(): TextProblem[] {
  const problems: TextProblem[] = [];
  // Text in a modal dialog sits over the dimmed page: only text in the same layer can overlap.
  const pieces: { element: Element; text: string; rect: DOMRect; layer: Element | null }[] = [];
  const page = { width: document.documentElement.clientWidth, height: document.documentElement.scrollHeight };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const canvas = document.createElement("canvas").getContext("2d")!;

  // A text box spans the font's whole ascent and descent, well past the letters at large sizes:
  // keep only the height the letters' ink takes, from the canvas's measure of the same text.
  function ink(rect: DOMRect, element: Element, text: string): DOMRect {
    const style = getComputedStyle(element);
    canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const m = canvas.measureText(text);
    const scale = rect.height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
    const top = rect.top + scale * (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent);
    const bottom = rect.top + scale * (m.fontBoundingBoxAscent + m.actualBoundingBoxDescent);
    return new DOMRect(rect.left, top, rect.width, bottom - top);
  }

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim() ?? "";
    const element = node.parentElement;
    if (!text || !element || element.closest(".sr-only, script, style")) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;

    // SVG text measures as its element; HTML text by its line boxes.
    let rects: DOMRect[];
    if (element instanceof SVGElement) {
      rects = [element.getBoundingClientRect()];
    } else {
      const range = document.createRange();
      range.selectNodeContents(node);
      rects = [...range.getClientRects()];
    }
    for (const line of rects) {
      if (line.width < 1 || line.height < 1) continue;
      const rect = ink(line, element, text);
      // Lists that scroll hide rows on purpose: text scrolled out of view is skipped. Boxes that
      // hide or clip their overflow are what cut text.
      let scrolledAway = false;
      let cutBy: Element | undefined;
      for (let box = element as Element | null; box && box !== document.documentElement; box = box.parentElement) {
        const style = getComputedStyle(box);
        const edge = box.getBoundingClientRect();
        const outside = (axis: "x" | "y") =>
          axis === "x" ? rect.left < edge.left - 1 || rect.right > edge.right + 1 : rect.top < edge.top - 1 || rect.bottom > edge.bottom + 1;
        for (const [axis, overflow] of [["x", style.overflowX], ["y", style.overflowY]] as const) {
          if ((overflow === "auto" || overflow === "scroll") && outside(axis)) scrolledAway = true;
          if ((overflow === "hidden" || overflow === "clip") && outside(axis)) cutBy ??= box;
        }
        if (scrolledAway) break;
      }
      if (scrolledAway) continue;
      pieces.push({ element, text, rect, layer: element.closest("dialog:modal") });
      if (cutBy) problems.push({ problem: `cut by <${cutBy.tagName.toLowerCase()} class="${cutBy.getAttribute("class") ?? ""}">`, text });
      const top = rect.top + scrollY;
      if (rect.left < -1 || rect.right > page.width + 1 || top < -1 || top + rect.height > page.height + 1) {
        problems.push({ problem: "off the page", text });
      }
    }
    if (!(element instanceof SVGElement) && getComputedStyle(element).textOverflow === "ellipsis" && element.scrollWidth > element.clientWidth) {
      problems.push({ problem: "cut off with an ellipsis", text });
    }
  }

  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i]!;
      const b = pieces[j]!;
      if (a.element === b.element || a.element.contains(b.element) || b.element.contains(a.element) || a.layer !== b.layer) continue;
      const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      // A pixel of slack: line boxes of neighbouring lines can touch.
      if (width > 1 && height > 1) problems.push({ problem: "overlaps", text: a.text, other: b.text });
    }
  }
  return problems;
}
