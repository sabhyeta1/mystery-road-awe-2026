// DEVELOPMENT-ONLY WebSocket server (Exercise 7, Demo 2).
// It runs inside the same Node process and on the same port as the REST API (see index.js).

import { WebSocketServer } from "ws";

export function attachWebSocketServer(httpServer) {
  // path: "/ws" means only requests to ws://host:3001/ws are upgraded to WebSockets.
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  // "connection" fires once for every browser tab that completes the handshake.
  wss.on("connection", (socket) => {
    console.log("[ws] open (connected sockets: " + wss.clients.size + ")");

    socket.on("message", (raw) => {
      console.log("[ws] message " + raw.toString());
      socket.send(JSON.stringify({ type: "pong" }));
    });

    socket.on("close", (code, reason) => {
      console.log("[ws] close code=" + code + " reason=" + reason.toString());
    });

    socket.on("error", (error) => {
      console.error("[ws] error", error);
    });
  });

  return wss;
}