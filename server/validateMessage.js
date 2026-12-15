// @ts-check
// Runtime validation of everything a browser sends (Exercise 7, Demo 9).
// TypeScript types disappear when the code runs, and anyone can open a WebSocket to this server
// without using our React app. So every incoming message is treated as untrusted text until it
// has passed through parseClientMessage().

/** @typedef {import("../src/shared/protocol").ClientMessage} ClientMessage */

/**
 * @param {string} reason
 * @returns {{ ok: false, reason: string }}
 */
function reject(reason) {
  return { ok: false, reason };
}

/**
 * @param {string} raw the text that arrived over the socket
 * @param {Set<string>} evidenceIds the evidence ids that really exist in the case data
 * @returns {{ ok: true, message: ClientMessage } | { ok: false, reason: string }}
 */
export function parseClientMessage(raw, evidenceIds) {
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return reject("Message is not valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return reject("Message must be a JSON object");
  }
  const { type, evidenceId } = /** @type {Record<string, unknown>} */ (parsed);

  // A NEW object is built from the checked fields. Extra fields sent by the client are dropped.
  if (type === "request-state") {
    return { ok: true, message: { type: "request-state" } };
  }

  if (type === "toggle-bookmark") {
    if (typeof evidenceId !== "string") {
      return reject("toggle-bookmark needs an evidenceId that is a string");
    }
    if (!evidenceIds.has(evidenceId)) {
      return reject("Unknown evidence id: " + evidenceId.slice(0, 40));
    }
    return { ok: true, message: { type: "toggle-bookmark", evidenceId } };
  }

  return reject("Unknown message type");
}
