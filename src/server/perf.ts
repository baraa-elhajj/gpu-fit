// `npm run perf -- [repo]`: how long a first verdict takes, and how long it would take at 50 Mbps.
//
// It reads the repo live from Hugging Face, as the server does on a cache miss, and times every
// request: the wait for an answer, the bytes, and the download. Throttling can only slow a link
// down, so on a connection slower than 50 Mbps the 50 Mbps figure is worked out from the bytes:
// the same waits and computing, plus the bytes at 6.25 MB/s. The browser adds nothing that
// matters: once `/api/model` answers, the verdict is a sum.
import { sharedLlama } from "./llama.js";
import { loadModel } from "./model.js";

const repo = process.argv[2] ?? "unsloth/Qwen3-32B-GGUF";
const MBPS_50 = 50e6 / 8;

type Request = { what: string; start: number; answered: number; end: number; bytes: number };
const requests: Request[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  const range = new Headers(init?.headers).get("range");
  const entry: Request = { what: `${method} ${url.pathname.slice(0, 60)}${range ? ` (${range})` : ""}`, start: performance.now(), answered: 0, end: 0, bytes: 0 };
  requests.push(entry);
  const response = await realFetch(input, init);
  entry.answered = entry.end = performance.now();
  if (!response.body) return response;
  const counted = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        entry.bytes += chunk.byteLength;
        entry.end = performance.now();
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(counted, { status: response.status, statusText: response.statusText, headers: response.headers });
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

let started = performance.now();
await sharedLlama();
console.log(`llama.cpp loaded in ${seconds(performance.now() - started)} (the server does this at startup)\n`);

started = performance.now();
const model = await loadModel(repo);
const total = performance.now() - started;

let waiting = 0;
let downloading = 0;
let bytes = 0;
let networkEnd = started;
for (const r of requests) {
  const wait = r.answered - r.start;
  const download = r.end - r.answered;
  waiting += wait;
  downloading += download;
  bytes += r.bytes;
  networkEnd = Math.max(networkEnd, r.end);
  console.log(`${r.what}\n  answered after ${seconds(wait)}, ${(r.bytes / 1e6).toFixed(2)} MB in ${seconds(download)}`);
}
const computing = total - waiting - downloading;
const at50 = waiting + bytes / MBPS_50 / 1e-3 + computing;
const here = bytes && downloading ? (bytes * 8) / (downloading / 1000) / 1e6 : 0;

console.log(`
${model.name}: ${model.files.length} files, ${model.context.length} context stops
Here:      ${seconds(total)} (${requests.length} requests, ${(bytes / 1e6).toFixed(2)} MB at about ${here.toFixed(1)} Mbps)
  waiting for answers ${seconds(waiting)}, downloading ${seconds(downloading)}, computing ${seconds(computing)}
At 50 Mbps: about ${seconds(at50)} (the same waits and computing, ${seconds(bytes / MBPS_50 / 1e-3)} to download). The PRD's target is 4 s.`);
process.exit(0);
