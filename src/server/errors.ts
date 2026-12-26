import type { ApiError } from "../shared/types.js";

/** A failure the client shows as one of the PRD's error messages. */
export class ApiFailure extends Error {
  constructor(
    readonly code: ApiError["error"],
    readonly retryAfter?: number,
  ) {
    super(code);
  }

  toJSON(): ApiError {
    return this.retryAfter === undefined ? { error: this.code } : { error: this.code, retryAfter: this.retryAfter };
  }
}
