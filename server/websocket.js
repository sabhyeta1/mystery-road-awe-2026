// @ts-check
// DEVELOPMENT-ONLY WebSocket server (Exercise 7).
// It runs inside the same Node process and on the same port as the REST API (see index.js).
// The "@ts-check" line above makes TypeScript check this plain JavaScript file too, using the
// JSDoc comments below. That is how the server shares the message types with the browser.

import { WebSocket, WebSocketServer } from "ws";

/** @typedef {import("../src/shared/protocol").ServerMessage} ServerMessage */

// The server owns the list of who is connected: one entry per open socket (one per browser tab).
/** @type {Map<WebSocket, string>} socket -> display name, e.g. "Investigator-42" */
const clientNames = new Map();

function makeUniqueName() {
  const takenNames = new Set(clientNames.values());
  let name;
  do {
    name = "Investigator-" + (1 + Math.floor(Math.random() * 999));
  } while (takenNames.has(name));
  return name;
}

/**
 * Sends one message to one client. Only an OPEN socket may be written to.
 * @param {WebSocket} socket
 * @param {ServerMessage} message
 */
function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

// Tells every connected client who is online right now.
function broadcastPresence() {
  const names = [...clientNames.values()];
  for (const socket of clientNames.keys()) {
    send(socket, { type: "presence-updated", names });
  }
}

/** @param {import("node:http").Server} httpServer */
export function attachWebSocketServer(httpServer) {
  // path: "/ws" means only requests to ws://host:3001/ws are upgraded to WebSockets.
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  // "connection" fires once for every browser tab that completes the handshake.
  wss.on("connection", (socket) => {
    const name = makeUniqueName();
    clientNames.set(socket, name);
    console.log("[ws] open: " + name + " (connected: " + clientNames.size + ")");

    send(socket, { type: "welcome", name });
    broadcastPresence();

    socket.on("message", (raw) => {
      // Demo 6 turns this into real message handling.
      console.log("[ws] message from " + name + ": " + raw.toString());
    });

    socket.on("close", (code, reason) => {
      clientNames.delete(socket);
      console.log("[ws] close: " + name + " code=" + code + " reason=" + reason.toString());
      broadcastPresence();
    });

    socket.on("error", (error) => {
      console.error("[ws] error", error);
    });
  });

  return wss;
}
