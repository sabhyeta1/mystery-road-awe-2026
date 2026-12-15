import { useLiveSession } from "../live/LiveSessionContext";

// Shows this tab's own name and everyone who is connected. It only displays what the server
// said: the server owns the list, this component never changes it.
export function PresencePanel() {
  const { myName, onlineNames } = useLiveSession();

  if (myName === null) {
    return <p>Not connected to the live workspace.</p>;
  }

  return (
    <div className="presence-panel">
      <p>
        <strong>You are {myName}</strong>
      </p>
      <p>Online now ({onlineNames.length}):</p>
      <ul>
        {onlineNames.map((name) => (
          <li key={name}>
            {name}
            {name === myName ? " (you)" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
