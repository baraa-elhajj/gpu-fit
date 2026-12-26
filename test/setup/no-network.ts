// Tests use saved Hugging Face responses, never the live API. This blocks every
// socket that isn't loopback, so a test that reaches the network fails loudly.
import net from "node:net";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);
const connect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
  const host = targetHost(args);
  if (host !== undefined && !LOOPBACK.has(host)) {
    throw new Error(`Tests must not reach the network (tried ${host}). Use saved responses from test/fixtures/hf.`);
  }
  return Reflect.apply(connect, this, args);
} as typeof connect;

/** The host a `connect` call targets, or undefined for a local pipe or socket file. */
function targetHost(args: unknown[]): string | undefined {
  // Node's own callers pass their normalized arguments as one array.
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (typeof first === "object" && first !== null) {
    const options = first as { host?: string; path?: string };
    return options.path ? undefined : (options.host ?? "localhost");
  }
  if (typeof first === "number") {
    return typeof args[1] === "string" ? args[1] : "localhost";
  }
  return undefined;
}
