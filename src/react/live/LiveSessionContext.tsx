import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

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

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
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
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        console.warn("[live] ignored a message that is not JSON");
        return;
      }
      if (typeof message !== "object" || message === null) return;
      const { type, name, names } = message as Record<string, unknown>;
      if (type === "welcome" && typeof name === "string") {
        setMyName(name);
      } else if (type === "presence-updated" && isStringArray(names)) {
        setOnlineNames(names);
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
