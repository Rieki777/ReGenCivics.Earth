/**
 * Keeps the walk's server on this machine. Loaded before the server starts
 * (`node --import`), it refuses every connection that is not to this computer:
 * no letter, message, map lookup or search ping from an invented person can
 * reach anyone, whatever the code under test does. A refused address is
 * written to the log once, so a run shows what the server wanted to call.
 */
import net from "node:net";

const HERE = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "::"]);
const told = new Set();
const connect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function (...args) {
  // net.connect hands over [options, callback] already normalised; others pass
  // (options), (port, host) or (path).
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const to = first && typeof first === "object" ? first : { port: first, host: typeof args[1] === "string" ? args[1] : undefined };
  const host = String(to.host ?? to.hostname ?? "localhost").replace(/^\[|\]$/g, "");
  if (!to.path && !HERE.has(host)) {
    if (!told.has(host)) {
      told.add(host);
      console.log(`[stay-home] refused a connection to ${host}`);
    }
    process.nextTick(() => this.destroy(Object.assign(new Error(`The walk stays on this machine: ${host} was refused`), { code: "ECONNREFUSED" })));
    return this;
  }
  return connect.apply(this, args);
};
