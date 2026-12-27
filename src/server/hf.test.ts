import { afterEach, describe, expect, test, vi } from "vitest";
import { savedSearch } from "../../test/fixtures/hf.js";
import { checkFileAccess, fetchTree, searchModels } from "./hf.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Replaces `fetch` with one that answers every request with `answer`. */
function answer(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn(async (url: string | URL, init?: RequestInit) => respond(String(url), init));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const json = (body: unknown, headers: Record<string, string> = {}) => Response.json(body, { headers });

describe("search", () => {
  test("asks for GGUF repos by downloads, with their download counts and gated state", async () => {
    const fetch = answer(() => json(savedSearch("qwen3")));
    const results = await searchModels("qwen3");
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe("https://huggingface.co/api/models");
    expect([...url.searchParams]).toEqual([
      ["search", "qwen3"],
      ["filter", "gguf"],
      ["sort", "downloads"],
      ["limit", "20"],
      ["expand", "downloads"],
      ["expand", "gated"],
    ]);
    expect(results).toHaveLength(20);
    expect(results[0]).toEqual({ repo: "unsloth/Qwen3.8-Flash-Next-GGUF", downloads: 9663173, gated: false });
  });

  test("gated repos, manual or automatic approval, are gated", async () => {
    answer(() => json(savedSearch("gemma-3-google")));
    const results = await searchModels("gemma-3");
    expect(results.find((r) => r.repo === "google/gemma-3-1b-it-qat-q4_0-gguf")?.gated).toBe(true);
    expect(results.find((r) => r.repo === "google/gemma-4-31B-it-qat-q4_0-gguf")?.gated).toBe(false);
  });

  test("with HF_TOKEN set, nothing says Login needed", async () => {
    vi.stubEnv("HF_TOKEN", "hf_secret");
    answer(() => json(savedSearch("gemma-3-google")));
    expect((await searchModels("gemma-3")).some((r) => r.gated)).toBe(false);
  });
});

describe("file list", () => {
  test("follows pagination, only on huggingface.co", async () => {
    answer((url) =>
      url.includes("cursor=2")
        ? json([{ type: "file", path: "b.gguf", size: 2 }], { link: '<https://elsewhere.example/page3>; rel="next"' })
        : json([{ type: "file", path: "a.gguf", size: 1 }], {
            link: '<https://huggingface.co/api/models/o/r/tree/main?recursive=true&cursor=2>; rel="next"',
          }),
    );
    expect((await fetchTree("o/r")).map((entry) => entry.path)).toEqual(["a.gguf", "b.gguf"]);
  });

  test("sends HF_TOKEN when it's set", async () => {
    vi.stubEnv("HF_TOKEN", "hf_secret");
    const fetch = answer(() => json([]));
    await fetchTree("o/r");
    expect(fetch.mock.calls[0]![1]?.headers).toEqual({ authorization: "Bearer hf_secret" });
  });
});

describe("errors", () => {
  test.each([401, 403])("%i is gated", async (status) => {
    answer(() => new Response(null, { status }));
    await expect(fetchTree("o/r")).rejects.toMatchObject({ code: "gated" });
  });

  test("429 is rate_limited, with the seconds from the RateLimit header", async () => {
    answer(() => new Response(null, { status: 429, headers: { ratelimit: '"api";r=0;t=55' } }));
    await expect(fetchTree("o/r")).rejects.toMatchObject({ code: "rate_limited", retryAfter: 55 });
  });

  test("429 falls back to Retry-After, then to 60 seconds", async () => {
    answer(() => new Response(null, { status: 429, headers: { "retry-after": "30" } }));
    await expect(fetchTree("o/r")).rejects.toMatchObject({ code: "rate_limited", retryAfter: 30 });
    answer(() => new Response(null, { status: 429 }));
    await expect(fetchTree("o/r")).rejects.toMatchObject({ code: "rate_limited", retryAfter: 60 });
  });

  test("no network is offline", async () => {
    answer(() => Promise.reject(new TypeError("fetch failed")));
    await expect(searchModels("qwen3")).rejects.toMatchObject({ code: "offline" });
  });

  test("anything else is a plain error", async () => {
    answer(() => new Response(null, { status: 500 }));
    await expect(fetchTree("o/r")).rejects.toThrow("Hugging Face answered 500");
  });
});

describe("file access", () => {
  test("a redirect to the file's storage means the file can be read", async () => {
    const fetch = answer(() => new Response(null, { status: 302, headers: { location: "https://cas-bridge.xethub.hf.co/x" } }));
    await checkFileAccess("https://huggingface.co/o/r/resolve/main/a.gguf");
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: "HEAD", redirect: "manual" });
  });

  test("a gated file is refused with 401", async () => {
    answer(() => new Response(null, { status: 401, headers: { "x-error-code": "GatedRepo" } }));
    await expect(checkFileAccess("https://huggingface.co/o/r/resolve/main/a.gguf")).rejects.toMatchObject({ code: "gated" });
  });
});
