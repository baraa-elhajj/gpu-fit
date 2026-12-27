import { useEffect, useId, useRef, useState } from "react";
import type { SearchResult } from "../../shared/types.js";
import { api, RequestFailure } from "../api.js";
import { failureMessage, formatDownloads, noResults } from "../copy.js";
import { focusSoon, useDismiss } from "./useDismiss.js";

const MIN_LENGTH = 2;
const DEBOUNCE = 250;

type Search =
  | { status: "loading"; q: string; results?: SearchResult[] }
  | { status: "done"; q: string; results: SearchResult[] }
  | { status: "failed"; q: string; failure: RequestFailure };

/** Hugging Face search as you type: debounced, and each new query cancels the last. */
function useSearch(query: string): Search | undefined {
  const [search, setSearch] = useState<Search>();
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_LENGTH) {
      setSearch(undefined);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearch((last) => ({ status: "loading", q, results: last?.status === "failed" ? undefined : last?.results }));
      api.search(q, controller.signal).then(
        (results) => setSearch({ status: "done", q, results }),
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setSearch({ status: "failed", q, failure: error instanceof RequestFailure ? error : new RequestFailure("unknown") });
        },
      );
    }, DEBOUNCE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return search;
}

/**
 * The model's place in the question: its name as a button once one is picked, a search field
 * otherwise. Results open below with owner/name and downloads. `/` focuses it from anywhere.
 */
export function ModelField({ name, autoFocus, onPick }: { name?: string; autoFocus?: boolean; onPick: (repo: string) => void }) {
  const [editing, setEditing] = useState(!name);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const search = useSearch(query);
  const results = search && "results" in search ? (search.results ?? []) : [];
  const showing = editing || !name;

  // A picked model shows as its name; no model means the field is always there.
  useEffect(() => setEditing(!name), [name]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || target.closest("input, textarea, select, [contenteditable], dialog")) return;
      event.preventDefault();
      edit("all");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => setActive(0), [search?.q]);

  /**
   * Turns the name into the field, keeping the name in it so it can be changed a little, and opens
   * its results. A click puts the cursor at the end; `/`, a new search, selects the name so typing replaces it.
   */
  function edit(select: "end" | "all") {
    // With no model picked the field is already there: keep what's been typed.
    if (name) {
      setQuery(name);
      setOpen(true);
    }
    setEditing(true);
    requestAnimationFrame(() => {
      const field = input.current;
      if (!field) return;
      field.focus();
      if (select === "all") field.select();
      else field.setSelectionRange(field.value.length, field.value.length);
    });
  }

  function pick(result: SearchResult | undefined) {
    if (!result) return;
    setQuery("");
    setOpen(false);
    setEditing(false);
    onPick(result.repo);
    focusSoon(button);
  }

  /** Closes the results and, with a model picked, goes back to its name. */
  function stopEditing(refocus: boolean) {
    setOpen(false);
    if (!name) return;
    setEditing(false);
    if (refocus) focusSoon(button);
  }

  useDismiss(box, editing || open, () => stopEditing(false));

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (results.length) setActive((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(results[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (open && search) setOpen(false);
      else stopEditing(true);
    }
  }

  if (!showing) {
    return (
      <button
        ref={button}
        type="button"
        onClick={() => edit("end")}
        className="cursor-pointer rounded-sm font-bold underline decoration-dotted decoration-2 underline-offset-[6px] hover:decoration-solid focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-silk"
      >
        {name}
      </button>
    );
  }

  const listOpen = open && search !== undefined;
  return (
    <span ref={box} className="relative inline-block max-wide:static">
      <input
        ref={input}
        role="combobox"
        aria-label="Model name on Hugging Face"
        aria-expanded={listOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={listOpen && results[active] ? `${listId}-${active}` : undefined}
        autoFocus={autoFocus && !name}
        autoComplete="off"
        spellCheck={false}
        size={9}
        placeholder="a model"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className="max-w-[16em] min-w-[5em] border-b-[3px] border-current bg-transparent font-bold field-sizing-content placeholder:font-[450] placeholder:text-current focus:outline-3 focus:outline-offset-1 focus:outline-silk"
      />
      {listOpen && (
        <div className="absolute top-full left-0 z-30 mt-3 w-[600px] max-w-[calc(100vw-2rem)] rounded-lg bg-chip p-2 text-[18px] font-medium text-white shadow-2xl max-wide:inset-x-0 max-wide:w-auto max-wide:max-w-none max-wide:text-[16px]">
          {search.status === "failed" ? (
            <p className="px-3 py-2">{failureMessage(search.failure.code, search.failure.retryAfter)}</p>
          ) : search.status === "done" && results.length === 0 ? (
            <p className="px-3 py-2">{noResults(search.q)}</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2 text-white/70">Searching Hugging Face…</p>
          ) : null}
          <ul id={listId} role="listbox" aria-label="Models on Hugging Face">
            {results.map((result, i) => {
              const [owner, repoName] = result.repo.split("/");
              return (
                <li
                  key={result.repo}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(result)}
                  className="flex cursor-pointer items-baseline gap-4 rounded-md px-3 py-2 aria-selected:bg-white/12"
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <span className="text-white/70">{owner}/</span>
                    <span className="font-semibold">{repoName}</span>
                  </span>
                  {result.gated && <span className="shrink-0 rounded bg-white/15 px-2 text-[14px] font-semibold">Login needed</span>}
                  <span className="shrink-0 text-[15px] text-white/70">{formatDownloads(result.downloads)} downloads</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </span>
  );
}
