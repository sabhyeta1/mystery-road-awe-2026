import { useEffect, useRef, useState } from "react";

type LabStatus = "connecting" | "open" | "closed" | "failed";

// The page is served by Vite on port 5173. Vite forwards /ws to the Node server (vite.config.js),
// so the browser only ever talks to its own origin. https pages must use wss:// instead of ws://.
function getSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return protocol + "//" + window.location.host + "/ws";
}

// EXPERIMENT (Exercise 7, Demo 2): the smallest possible WebSocket client.
// To run it live: render <WebSocketLab /> inside AppHeader and open the browser console.
export function WebSocketLab() {
  const [status, setStatus] = useState<LabStatus>("connecting");
  const [reply, setReply] = useState("(nothing received yet)");
  // Changing this number re-runs the effect below, which opens a brand-new connection.
  const [attempt, setAttempt] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    setStatus("connecting");
    const socket = new WebSocket(getSocketUrl());
    socketRef.current = socket;
    let isCurrent = true; // false once this effect has been cleaned up
    let wasOpen = false; // did this connection ever reach "open"?

    socket.onopen = () => {
      console.log("[ws] open");
      wasOpen = true;
      if (!isCurrent) return;
      setStatus("open");
      socket.send(JSON.stringify({ type: "ping" })); // the one message this demo sends
    };

    socket.onmessage = (event) => {
      console.log("[ws] message", event.data);
      if (isCurrent) setReply(String(event.data)); // event.data is always a string here
    };

    socket.onerror = () => {
      // The browser deliberately gives no details about why it failed.
      console.warn("[ws] error");
    };

    socket.onclose = (event) => {
      console.log("[ws] close", { code: event.code, wasClean: event.wasClean, wasOpen });
      if (isCurrent) setStatus(wasOpen ? "closed" : "failed");
    };

    return () => {
      isCurrent = false;
      socket.close();
    };
  }, [attempt]);

  function sendPing(): void {
    socketRef.current?.send(JSON.stringify({ type: "ping" }));
  }

  function closeConnection(): void {
    socketRef.current?.close(1000, "closed by the user");
  }

  return (
    <div>
      <p>
        <strong>WebSocket status:</strong> {status}
      </p>
      <p>
        <strong>Last reply from server:</strong> {reply}
      </p>
      <button type="button" onClick={sendPing} disabled={status !== "open"}>
        Send ping
      </button>{" "}
      <button type="button" onClick={closeConnection} disabled={status !== "open"}>
        Close connection
      </button>{" "}
      <button type="button" onClick={() => setAttempt(attempt + 1)}>
        Connect again
      </button>
    </div>
  );
}
