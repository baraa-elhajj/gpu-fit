const FIRST_STOP = 2048;
const DEFAULT_CONTEXT = 8192;

/** 2K, doubling up to the model's maximum, plus that maximum if it falls between stops. */
export function contextStops(max: number): number[] {
  const stops: number[] = [];
  for (let tokens = FIRST_STOP; tokens <= max; tokens *= 2) stops.push(tokens);
  if (stops.at(-1) !== max) stops.push(max);
  return stops;
}

/** 8K, or the maximum if lower. */
export function defaultContext(max: number): number {
  return Math.min(DEFAULT_CONTEXT, max);
}

/** 8192 becomes "8K", 1048576 becomes "1M". */
export function formatTokens(tokens: number): string {
  if (tokens % 1024 ** 2 === 0) return `${tokens / 1024 ** 2}M`;
  if (tokens % 1024 === 0) return `${tokens / 1024}K`;
  return String(tokens);
}
