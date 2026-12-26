import type { FastifyPluginAsync } from "fastify";
import type { ApiError, GpuOption, SearchResult } from "../shared/types.js";
import type { ModelStore } from "./cache.js";
import { ApiFailure } from "./errors.js";
import type { DetectedHardware } from "./hardware.js";
import { REPO } from "./hf.js";

export type ApiDeps = {
  detectHardware: () => Promise<DetectedHardware>;
  gpuOptions: () => GpuOption[];
  search: (q: string) => Promise<SearchResult[]>;
  models: ModelStore;
};

const STATUS: Record<ApiError["error"], number> = {
  no_gguf: 404,
  gated: 403,
  unsupported: 422,
  rate_limited: 429,
  offline: 503,
};

/** The `/api` routes. Failures the client explains come back as `ApiError` JSON. */
export function api(deps: ApiDeps): FastifyPluginAsync {
  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof ApiFailure) {
        if (error.retryAfter !== undefined) reply.header("retry-after", error.retryAfter);
        return reply.code(STATUS[error.code]).send(error.toJSON());
      }
      if ((error as { validation?: unknown }).validation) {
        return reply.code(400).send({ message: (error as Error).message });
      }
      console.error(error);
      return reply.code(500).send({ message: "Something went wrong in GPU Fit's server." });
    });

    app.get("/hardware", () => deps.detectHardware());

    const gpus = deps.gpuOptions();
    app.get("/gpus", () => gpus);

    app.get<{ Querystring: { q: string } }>(
      "/search",
      { schema: { querystring: query({ q: { type: "string", minLength: 2, maxLength: 200 } }) } },
      (request) => deps.search(request.query.q.trim()),
    );

    app.get<{ Querystring: { repo: string } }>(
      "/model",
      { schema: { querystring: query({ repo: { type: "string", pattern: REPO.source, maxLength: 200 } }) } },
      (request) => deps.models.get(request.query.repo),
    );
  };
}

function query(properties: Record<string, object>) {
  return { type: "object", required: Object.keys(properties), properties };
}
