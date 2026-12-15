// @ts-check
// DEVELOPMENT-ONLY WebSocket server (Exercise 7).
// It runs inside the same Node process and on the same port as the REST API (see index.js).
// The "@ts-check" line above makes TypeScript check this plain JavaScript file too, using the
// JSDoc comments. That is how the server shares the message types with the browser.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { parseClientMessage } from "./validateMessage.js";
import { WorkspaceSession } from "./workspaceSession.js";

const EVIDENCE_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "data",
  "evidence.json",
);

// No message of this app is anywhere near this big. Bigger frames are refused by the library.
const MAX_MESSAGE_BYTES = 1024;

// The ids of all evidence items in the case data. Read once when the server starts.
function loadEvidenceIds() {
  try {
    /** @type {{ id: string }[]} */
    const evidence = JSON.parse(readFileSync(EVIDENCE_FILE, "utf-8"));
    return new Set(evidence.map((item) => item.id));
  } catch (error) {
    console.error("[ws] could not read the evidence ids, every bookmark will be rejected", error);
    return new Set();
  }
}

/** @param {import("node:http").Server} httpServer */
export function attachWebSocketServer(httpServer) {
  // path: "/ws" means only requests to ws://host:3001/ws are upgraded to WebSockets.
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
    maxPayload: MAX_MESSAGE_BYTES,
  });

  // The one and only shared Workspace session. Every connected tab belongs to it.
  const session = new WorkspaceSession();
  const evidenceIds = loadEvidenceIds();

  // "connection" fires once for every browser tab that completes the handshake.
  wss.on("connection", (socket) => {
    const name = session.join(socket);
    console.log("[ws] open: " + name + " (connected: " + session.size + ")");

    socket.on("message", (raw) => {
      // Nothing from the network is trusted: validate first, act second.
      const result = parseClientMessage(raw.toString(), evidenceIds);
      if (!result.ok) {
        console.warn("[ws] rejected a message from " + name + ": " + result.reason);
        session.sendError(socket, result.reason);
        return;
      }

      const message = result.message;
      console.log("[ws] message from " + name + ": " + message.type);
      switch (message.type) {
        case "toggle-bookmark":
          session.toggleBookmark(message.evidenceId);
          break;
        case "request-state":
          session.sendState(socket);
          break;
      }
    });

    socket.on("close", (code, reason) => {
      session.leave(socket);
      console.log("[ws] close: " + name + " code=" + code + " reason=" + reason.toString());
    });

    socket.on("error", (error) => {
      console.error("[ws] error", error);
    });
  });

  return wss;
}
