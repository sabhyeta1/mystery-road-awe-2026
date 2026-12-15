import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ServerMessage } from "../../shared/protocol";

interface LiveSessionValue {
  // This tab's own display name. null until the server has sent its "welcome" message.
  myName: string | null;
  // Everyone who is connected right now, as last reported by the server.
  onlineNames: string[];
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

// Owns this tab's one WebSocket connection. App mounts it above every view, so the connection
// lives as long as the app is open, not just while the Workspace is on screen.
export function LiveSessionProvider({ children }: { children: ReactNode }) {
  const [myName, setMyName] = useState<string | null>(null);
  const [onlineNames, setOnlineNames] = useState<string[]>([]);

  useEffect(() => {
    const socket = new WebSocket(getSocketUrl());
    let isCurrent = true; // false once this effect has been cleaned up

    socket.onmessage = (event) => {
      if (!isCurrent) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        console.warn("[live] ignored a message that is not JSON");
        return;
      }
      if (typeof parsed !== "object" || parsed === null || !("type" in parsed)) return;

      // This cast is a promise to TypeScript, not a check: types exist only at compile time.
      // It is acceptable here because the browser trusts its own server. The server must never
      // do the same with messages from browsers (that is Demo 9).
      const message = parsed as ServerMessage;

      switch (message.type) {
        case "welcome":
          setMyName(message.name);
          break;
        case "presence-updated":
          setOnlineNames(message.names);
          break;
        case "workspace-state":
        case "bookmarks-updated":
          // Demo 6 stores message.bookmarks here.
          break;
        default:
          assertNever(message);
      }
    };

    socket.onclose = () => {
      // Without a connection the old names would be out of date, so do not show them.
      if (!isCurrent) return;
      setMyName(null);
      setOnlineNames([]);
    };

    return () => {
      isCurrent = false;
      socket.close();
    };
  }, []);

  const value: LiveSessionValue = { myName, onlineNames };
  return <LiveSessionContext.Provider value={value}>{children}</LiveSessionContext.Provider>;
}

export function useLiveSession(): LiveSessionValue {
  const value = useContext(LiveSessionContext);
  if (value === null) {
    throw new Error("useLiveSession must be used inside a <LiveSessionProvider>");
  }
  return value;
}
