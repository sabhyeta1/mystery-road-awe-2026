import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { ClientMessage, ServerMessage } from "../../shared/protocol";

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "disconnected";

// How long to wait before the one automatic reconnect attempt.
const RECONNECT_DELAY_MS = 2000;

interface LiveSessionValue {
  status: ConnectionStatus;
  // This tab's own display name. null while there is no connection.
  myName: string | null;
  // Everyone who is connected right now, as last reported by the server.
  onlineNames: string[];
  // The shared bookmarks (evidence ids), exactly as the server last sent them. While the
  // connection is down this is the last known set, which may be out of date.
  sharedBookmarks: string[];
  // Asks the server to flip one bookmark. Nothing changes on screen until the server answers.
  toggleBookmark: (evidenceId: string) => void;
  // Manual retry, for the "Try again" button after the automatic retry has failed.
  reconnect: () => void;
}

const LiveSessionContext = createContext<LiveSessionValue | null>(null);

// Vite forwards /ws to the Node server (vite.config.js). https pages must use wss://.
function getSocketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return protocol + "//" + window.location.host + "/ws";
}

// Compile-time safety net: if a new ServerMessage type is added to the protocol but not handled
// in the switch below, `message` is no longer of type `never` and this file stops compiling.
function assertNever(message: never): void {
  console.warn("[live] unhandled message", message);
}

// The only function that writes to the socket, so only valid ClientMessages can be sent.
function sendClientMessage(socket: WebSocket, message: ClientMessage): void {
  socket.send(JSON.stringify(message));
}

// Owns this tab's one WebSocket connection. App mounts it above every view, so the connection
// lives as long as the app is open, not just while the Workspace is on screen.
export function LiveSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [myName, setMyName] = useState<string | null>(null);
  const [onlineNames, setOnlineNames] = useState<string[]>([]);
  const [sharedBookmarks, setSharedBookmarks] = useState<string[]>([]);

  // The current socket, kept in a ref because changing it must not cause a re-render.
  const socketRef = useRef<WebSocket | null>(null);
  // The effect below fills this in, so that the "Try again" button can call into it.
  const reconnectRef = useRef<() => void>(() => {});

  useEffect(() => {
    let isCurrent = true; // false once this effect has been cleaned up
    let retryTimer: number | undefined;
    // true from the moment the connection is lost until it is open again. It guarantees ONE
    // automatic retry per loss: a second failure moves to "disconnected" instead of looping.
    let retryUsed = false;

    function connect(): void {
      const socket = new WebSocket(getSocketUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        if (!isCurrent || socketRef.current !== socket) return;
        const isReconnect = retryUsed;
        retryUsed = false;
        setStatus("live");
        if (isReconnect) {
          // Broadcasts sent while we were away are gone for good, so ask for the current set
          // instead of assuming that nothing happened.
          sendClientMessage(socket, { type: "request-state" });
        }
      };

      socket.onmessage = (event) => {
        if (!isCurrent || socketRef.current !== socket) return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(event.data));
        } catch {
          console.warn("[live] ignored a message that is not JSON");
          return;
        }
        if (typeof parsed !== "object" || parsed === null || !("type" in parsed)) return;

        // This cast is a promise to TypeScript, not a check: types exist only at compile time.
        // It is acceptable here because the browser trusts its own server. The server must
        // never do the same with messages from browsers (see server/validateMessage.js).
        const message = parsed as ServerMessage;

        switch (message.type) {
          case "welcome":
            setMyName(message.name);
            break;
          case "presence-updated":
            setOnlineNames(message.names);
            break;
          case "workspace-state":
            // The complete set, sent after joining and whenever this tab asks for it.
            console.log("[live] workspace-state", message.bookmarks);
            setSharedBookmarks(message.bookmarks);
            break;
          case "bookmarks-updated":
            // The complete set again after ANY tab toggled something. It replaces the old set.
            console.log("[live] bookmarks-updated", message.bookmarks);
            setSharedBookmarks(message.bookmarks);
            break;
          case "error":
            console.warn("[live] the server rejected a message:", message.message);
            break;
          default:
            assertNever(message);
        }
      };

      socket.onclose = () => {
        if (!isCurrent || socketRef.current !== socket) return;
        // Names that were true a moment ago are not trustworthy any more. The bookmarks stay
        // visible (as last known), but toggling is blocked until we are live again.
        setMyName(null);
        setOnlineNames([]);
        if (!retryUsed) {
          retryUsed = true;
          setStatus("reconnecting");
          retryTimer = window.setTimeout(connect, RECONNECT_DELAY_MS);
        } else {
          setStatus("disconnected");
        }
      };
    }

    reconnectRef.current = () => {
      const current = socketRef.current;
      const isBusy =
        current !== null &&
        (current.readyState === WebSocket.OPEN || current.readyState === WebSocket.CONNECTING);
      if (!isCurrent || isBusy) return;
      window.clearTimeout(retryTimer);
      retryUsed = true; // a manual retry that fails does not start yet another automatic one
      setStatus("reconnecting");
      connect();
    };

    connect();

    return () => {
      isCurrent = false;
      window.clearTimeout(retryTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  function toggleBookmark(evidenceId: string): void {
    const socket = socketRef.current;
    if (socket === null || socket.readyState !== WebSocket.OPEN) {
      console.warn("[live] not connected, bookmark change ignored");
      return;
    }
    // No local state change here: the star only changes when the server's answer arrives.
    sendClientMessage(socket, { type: "toggle-bookmark", evidenceId });
  }

  const value: LiveSessionValue = {
    status,
    myName,
    onlineNames,
    sharedBookmarks,
    toggleBookmark,
    reconnect: () => reconnectRef.current(),
  };
  return <LiveSessionContext.Provider value={value}>{children}</LiveSessionContext.Provider>;
}

export function useLiveSession(): LiveSessionValue {
  const value = useContext(LiveSessionContext);
  if (value === null) {
    throw new Error("useLiveSession must be used inside a <LiveSessionProvider>");
  }
  return value;
}
