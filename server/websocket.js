// DEVELOPMENT-ONLY WebSocket server (Exercise 7).
// It runs inside the same Node process and on the same port as the REST API (see index.js).

import { WebSocket, WebSocketServer } from "ws";

// The server owns the list of who is connected: one entry per open socket (one per browser tab).
const clientNames = new Map(); // socket -> display name, e.g. "Investigator-42"

function makeUniqueName() {
  const takenNames = new Set(clientNames.values());
  let name;
  do {
    name = "Investigator-" + (1 + Math.floor(Math.random() * 999));
  } while (takenNames.has(name));
  return name;
}

// Sends one message to one client. Only an OPEN socket may be written to.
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
      console.log("[ws] message from " + name + ": " + raw.toString());
      send(socket, { type: "pong" });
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