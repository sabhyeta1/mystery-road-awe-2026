import { useLiveSession, type ConnectionStatus as Status } from "../live/LiveSessionContext";

const LABELS: Record<Status, string> = {
  connecting: "Connecting…",
  live: "Live",
  reconnecting: "Reconnecting…",
  disconnected: "Disconnected",
};

// Shows whether the live connection (bookmarks and presence) is working. It is part of the
// header, so it is visible on every page, not only in the Workspace.
export function ConnectionStatus() {
  const { status, reconnect } = useLiveSession();

  return (
    <span className={"connection-status connection-" + status} role="status">
      <span className="connection-dot" aria-hidden="true">
        ●
      </span>{" "}
      {LABELS[status]}
      {status === "disconnected" && (
        <>
          {" "}
          <button type="button" className="btn btn-small btn-primary" onClick={reconnect}>
            Try again
          </button>
        </>
      )}
    </span>
  );
}
