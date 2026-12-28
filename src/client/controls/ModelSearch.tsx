import { useEffect, useId, useRef, useState } from "react";
import type { SearchResult } from "../../shared/types.js";
import { api, RequestFailure } from "../api.js";
import { failureMessage, formatDownloads, noResults } from "../copy.js";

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
 * The model search, in the pop-up the model card opens: a field with its results always under it,
 * owner/name and downloads. Nothing is listed until 2 letters are typed. The picked model's name
 * starts in the field, so it can be changed a little: with the cursor at its end after a click,
 * selected after `/`, so typing replaces it.
 */
export function ModelSearch({ name, select, onPick }: { name?: string; select: "end" | "all"; onPick: (repo: string) => void }) {
  const [query, setQuery] = useState(name ?? "");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const search = useSearch(query);
  const results = search && "results" in search ? (search.results ?? []) : [];

  useEffect(() => setActive(0), [search?.q]);

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, listId]);

  // Once the dialog is open: focusing inside a dialog that isn't shown yet does nothing.
  useEffect(() => {
    requestAnimationFrame(() => {
      const field = input.current;
      if (!field) return;
      field.focus();
      if (select === "all") field.select();
      else field.setSelectionRange(field.value.length, field.value.length);
    });
  }, []);

  function pick(result: SearchResult | undefined) {
    if (result) onPick(result.repo);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length) setActive((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(results[active]);
    }
  }

  const message =
    search === undefined ? (
      <p className="px-5 py-2 text-white/70">Search Hugging Face by name.</p>
    ) : search.status === "failed" ? (
      <p className="px-5 py-2">{failureMessage(search.failure.code, search.failure.retryAfter)}</p>
    ) : search.status === "done" && results.length === 0 ? (
      <p className="px-5 py-2">{noResults(search.q)}</p>
    ) : results.length === 0 ? (
      <p className="px-5 py-2 text-white/70">Searching Hugging Face…</p>
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col text-[18px] font-medium max-wide:text-[16px]">
      <div className="p-2 pb-1">
        <input
          ref={input}
          role="combobox"
          aria-label="Model name on Hugging Face"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search models"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          className="w-full rounded-md bg-well px-3 py-2 placeholder:text-white/70 focus:outline-3 focus:outline-white"
        />
      </div>
      {message}
      <ul id={listId} role="listbox" aria-label="Models on Hugging Face" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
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
  );
}
