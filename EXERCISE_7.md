# Exercise 7 — WebSockets & Multiuser Applications

This exercise builds on Exercises 3–6. It introduces one small real-time feature: multiple browser tabs can see bookmark changes in the same investigation Workspace without reloading.

The server may live beside the Exercise 6 Node API and keeps its state in memory only. If it restarts, the shared bookmarks reset. A single shared session is enough for the required implementation.

## Corresponding manuscript reading

This exercise corresponds mainly to:

- **Chapter 23, WebSocket Foundations** — PDF pp. 168–175
- **Chapter 24, Designing a Multiuser Message Architecture** — PDF pp. 176–184
- **Chapter 25, Reliability and Security in Real-Time Applications** — PDF pp. 185–191, for the optional extensions and discussion

## Self-Check

The exercise has 10 required tasks. The optional extension questions are for those who want to explore the next level. They are not required for the basic exercise demonstration.

| # | Demo | Ready? |
|---|---|---|
| 1 | HTTP request-response vs. WebSockets | ☐ |
| 2 | Minimal WebSocket lifecycle | ☐ |
| 3 | Client identity and presence | ☐ |
| 4 | Small typed message protocol | ☐ |
| 5 | In-memory shared server state | ☐ |
| 6 | Live bookmark updates | ☐ |
| 7 | Why bookmarks are easy to synchronize | ☐ |
| 8 | Disconnect and reconnect | ☐ |
| 9 | Validation and security boundaries | ☐ |
| 10 | Data-flow explanation and limitations | ☐ |

---

## Demo 1 — HTTP request-response vs. WebSockets

### Required task

- [x] Create a short comparison of an Exercise 6 `fetch()` request and a WebSocket connection. Include who can send data, how long the connection lives, and how the client learns about a server-side change.

My Exercise 6 example is `fetchJson("/api/evidence")` in `caseApi.ts`. The WebSocket example is the bookmark messages this exercise adds.

| | `fetch()` (Exercise 6) | WebSocket (Exercise 7) |
|---|---|---|
| Who can send data | Only the browser starts a conversation. The server can only answer a request. | Both sides can send at any time. |
| How long the connection lives | One request and one response, then it ends. | It stays open until the browser or the server closes it. |
| How the client learns about a server-side change | It does not. It only sees the change when it asks again (for example with my "Reload data" button). | The server pushes a message the moment the change happens (for example `bookmarks-updated`). |
| Example in my app | `GET /api/evidence` returns `200 OK` plus JSON, then the connection is closed. | The browser sends `toggle-bookmark`. The server sends `bookmarks-updated` to every open tab. |

### Questions

- [x] Why would polling be less suitable for live bookmarks than a WebSocket?

Polling means every tab asks the server "anything new?" every few seconds. A bookmark change can only appear after the next ask, so the delay is up to the polling interval. Most requests also come back with nothing new, which wastes bandwidth and server work, and the cost grows with every open tab. Making polling feel live (say every 200 ms) makes the waste even worse. With a WebSocket the server pushes the change immediately, and it only sends something when something actually changed.

- [x] Why does the app still need REST endpoints for case data even after the Workspace gains a WebSocket connection?

Loading the case data (evidence, people, timeline, ...) is a normal request and answer: the browser needs it once, can retry it, and the answer has a URL. Plain HTTP also gives me caching, status codes, and everything I built in Exercise 6 (loading, error and empty states, cancellation). A WebSocket is for changes that happen live while the app is open. Using it for the case data would give up all of that and make the server more complicated, because it has to keep state for every open connection.

- [x] When would polling be a reasonable choice despite its disadvantages?

When changes are rare, a few seconds of delay is fine, or the platform cannot keep connections open (for example serverless hosting or strict proxies). A typical example is a CI status dashboard that refreshes every 30 seconds. Polling is plain HTTP, easy to cache, and needs no special server.

- [x] When would Server-Sent Events be a better fit than WebSockets?

When only the server needs to push data and the client acts through normal POST requests, for example notifications, news feeds or streaming the answer of an AI model token by token. SSE keeps one HTTP response open, reconnects automatically, and can resume where it left off (Last-Event-ID). It is simpler than a WebSocket because it is one-directional and plain HTTP.

---

## Demo 2 — Minimal WebSocket lifecycle

### Required task

- [x] Add a minimal WebSocket server and client. The client connects, sends one message, receives one response, and displays a connection status. Log `open`, `message`, `close`, and `error` while testing.

On the server I installed the `ws` package and created `server/websocket.js`. It creates a `WebSocketServer` on the same HTTP server and port as the REST API, at the path `/ws`, and logs `open`, `message`, `close` and `error` for every connection. For every message it answers with `{"type":"pong"}`. On the client I wrote a throwaway `WebSocketLab` component. It connects in a `useEffect` (with cleanup that closes the socket), sends `{"type":"ping"}` as soon as `onopen` fires, shows the answer, and shows the status `connecting`, `open`, `closed` or `failed`. In development, Vite forwards `/ws` to the Node server, so the browser only talks to its own origin.

What I saw while testing: a normal run logged `open`, then `message` with the pong. Clicking "Close connection" logged `close` with code 1000 and `wasClean: true`. Stopping the server while the connection was open logged `close` with code 1006 and `wasClean: false`. Connecting while the server was stopped gave `error`, then `close` with 1006, and `open` never happened.

### Questions

- [x] Why does a WebSocket connection begin with an HTTP-based handshake?

A WebSocket starts as an ordinary HTTP GET request with the headers `Upgrade: websocket` and `Connection: Upgrade`. The server answers `101 Switching Protocols`, and from then on the same TCP connection speaks the WebSocket protocol. Starting with HTTP means it uses the normal ports 80 and 443 and passes through proxies and firewalls that only understand HTTP. It also means the `Origin` header and cookies arrive with the request, so the server can accept or reject the client before upgrading. The `Sec-WebSocket-Accept` answer proves the server really understood the WebSocket handshake.

- [x] What is the difference between an open connection, a closed connection, and a failed connection attempt in the browser?

An open connection finished the handshake (readyState 1): `onopen` fired and both sides can send. A closed connection was open (or at least established) and then ended, so `onclose` fires. A failed attempt never became open, for example because the server was unreachable or refused the handshake. For it `onopen` never fires, and I get `onerror` followed by `onclose` with code 1006. In my lab I tell them apart with a `wasOpen` flag: `closed` if the connection had been open, `failed` if not.

- [x] How would you distinguish a deliberate client close from a network failure?

I look at the close event. A deliberate close, where both sides exchange close frames, gives `wasClean: true` and a normal code such as 1000. A network failure (Wi-Fi off, laptop asleep, server killed) gives code 1006 and `wasClean: false`, because no close frame arrived. On the client I can also remember that I called `close()` myself (a flag), so any other close is unexpected. A silent failure with no event at all can only be found with a heartbeat (ping and pong).

---

## Demo 3 — Client identity and presence

### Required task

- [x] Assign each connection a random display name, such as `Investigator-42`, and show the current name plus a list of connected names in the Workspace. Test with at least two browser tabs.

When a socket connects, the server picks a random name such as `Investigator-42` (it checks that no connected socket already has it) and stores it in a `Map` from socket to name in `server/websocket.js`. It sends that socket a `welcome` message with its name, and then sends every connected socket a `presence-updated` message with the full list of names. When a socket closes, the server removes its entry and broadcasts the new list. On the client, a `LiveSessionProvider` (mounted in `App`) opens one connection per tab and keeps `myName` and `onlineNames` in state. The Workspace shows them in a `PresencePanel` ("You are Investigator-42" and the list, with "(you)" next to my own name).

I tested with two tabs. The second tab showed both names, and the first tab updated without a reload. When I closed the second tab, the first tab went back to one name.

### Questions

- [x] Where does the authoritative list of connected users live?

On the server, in the `Map` of socket to name. The browsers only display what the latest `presence-updated` message says. A client cannot add or remove anyone from the list itself, so every tab sees the same list that the server holds.

- [x] What should happen to a user's presence entry when their connection closes?

The server's `close` handler for that socket deletes the entry from the map and broadcasts a new `presence-updated` to everyone who is still connected. Then every other tab removes that name from its list.

- [x] How could a tab crash or a laptop lose power make presence temporarily inaccurate?

In both cases no close frame is sent, so the server never gets a `close` event. From the server's point of view the connection is just silent, and it only notices when the operating system's TCP timeout gives up, which can take minutes. During that time the person stays in the list as a "ghost" entry. A heartbeat (the server pings every ~30 s and removes sockets that do not answer with a pong) fixes this, but even then presence can be wrong by up to one heartbeat interval.

- [x] What extra information would be needed to show which evidence item someone is viewing?

The client would have to tell the server which item it has open, for example with a new client message like `{ type: "viewing-evidence", evidenceId }`, sent when the open item in the Evidence view changes (and with no item when the person leaves it). The server would store more than a name per socket, for example `{ name, viewingEvidenceId }`, and `presence-updated` would carry those objects instead of just names so the UI can show the item next to each name. The server would also clear the item when the connection closes, and validate that the evidence id exists.

---

## Demo 4 — Small typed message protocol

### Required task

- [x] Define and share a small discriminated-union protocol covering the required messages:

```ts
type ClientMessage =
  | { type: "toggle-bookmark"; evidenceId: string }
  | { type: "request-state" };

type ServerMessage =
  | { type: "welcome"; name: string }
  | { type: "workspace-state"; bookmarks: string[] }
  | { type: "bookmarks-updated"; bookmarks: string[] }
  | { type: "presence-updated"; names: string[] };
```

I put both types in one file, `src/shared/protocol.ts`. The React client imports `ServerMessage` from it and handles messages in a `switch` on `message.type`, with an `assertNever` default so a forgotten case becomes a compile error. The server is plain JavaScript, so `server/websocket.js` starts with `// @ts-check` and uses a JSDoc `@typedef` that imports `ServerMessage` from the same file. Its `send()` function only accepts a `ServerMessage`. I added `server/websocket.js` to `tsconfig.json`, so `npm run typecheck` checks both sides. To test it, I renamed `names` to `onlineNames` in the protocol: TypeScript reported an error in the server and in the client until I undid it.

### Questions

- [x] Why is a `type` discriminator safer and clearer than one object with many optional properties?

With a union, the value of `type` tells TypeScript which other fields exist. Inside `case "welcome"` only `name` is available, and inside `case "presence-updated"` only `names`. A typo like `"welcom"` does not compile, and with `assertNever` a message type I forgot to handle is a compile error. With one object where everything is optional, any mix of fields compiles (even `{ type: "welcom", names: [] }`), every field has to be checked for `undefined`, and nothing tells me which fields belong to which message.

- [x] How are the message types shared between the browser and Node server, and what problem does that prevent?

Both sides use the same file, `src/shared/protocol.ts`. The browser imports the types normally. The server is JavaScript, so it uses `@ts-check` and a JSDoc import of the same types, and `tsconfig.json` includes the server file so `npm run typecheck` checks it. This prevents the two sides from drifting apart: if one side renames a field or invents a message the other does not know, the build fails instead of the app breaking at runtime. I tested it by renaming `names` in the protocol and got errors on both sides.

- [x] How would you add a message for a note update without changing the existing bookmark message shape?

I would only add new members to the unions, for example `{ type: "update-note"; evidenceId: string; text: string }` to `ClientMessage` and `{ type: "note-updated"; evidenceId: string; text: string }` to `ServerMessage`. The existing members stay exactly as they are. The `switch` with `assertNever` would then tell me every place that still needs a case for the new message.

- [x] Where should runtime validation be added?

On the server, at the boundary where raw data from a browser arrives, in the `message` handler of each socket. There the server parses the JSON, checks that it is an object, that `type` is one of the known types, that the other fields have the right types, and that the evidence id exists (Demo 9). TypeScript types disappear at runtime, so they cannot check data from the network. The client does a small check too, but the server must never trust what browsers send.

---

## Demo 5 — In-memory shared server state

### Required task

- [x] Store the shared bookmark ids in server memory. Send the current state to a newly connected client after it joins. Keep the single Workspace session scoped behind a small collection of session connections rather than scattering broadcast loops through message handlers.

I created a `WorkspaceSession` class in `server/workspaceSession.js`. It holds two private pieces of state: a `Map` of connected sockets to their names (the small collection of session connections) and a `Set` of bookmarked evidence ids. `join(socket)` gives the connection a name, sends `welcome`, then sends `workspace-state` with the current bookmarks, then broadcasts the new presence list. `leave(socket)` removes the connection and broadcasts presence again. The only loop over all clients is the private `#broadcast` method, so message handlers never contain their own broadcast loops. `server/websocket.js` creates exactly one `WorkspaceSession` and only calls its methods (`join`, `leave`, `toggleBookmark`, `sendState`, `sendError`). On the client, `LiveSessionProvider` stores the bookmarks from `workspace-state` in `sharedBookmarks`.

To test it, I toggled some bookmarks in one tab and then opened a new tab. The new tab logged `[live] workspace-state` with exactly those ids right after connecting, and showed the same stars without any click.

### Questions

- [x] Why should the server be the source of truth for shared bookmarks instead of trusting each browser's local state?

Browsers can disagree, be out of date, or send wrong data, and a tab that was closed or offline knows nothing about changes made meanwhile. If every browser trusted its own copy, the tabs would slowly drift apart. With the server as the source of truth there is one copy, the server decides the order of changes, and a new tab simply asks that copy for the current state. The server can also validate changes before applying them (Demo 9), which it cannot do with data that only lives in browsers.

- [x] What is lost when the server restarts, and why is that acceptable for this exercise?

Everything in memory: the shared bookmark set, the list of connected names, and all open connections (the tabs lose their connection and reconnect, see Demo 8). The case data is not lost, because it comes from the JSON files. It is acceptable here because the exercise only needs one shared demo session, and bookmarks are cheap to recreate. Adding a database would not teach anything about WebSockets.

- [x] What would need to change to support two isolated sessions instead of one?

Instead of one `WorkspaceSession`, the server would keep a `Map` from a session id to a `WorkspaceSession`, each with its own clients and bookmarks. The client would have to say which session it wants to join, for example in the URL (`/ws?session=abc`) or with a new `join` message in the protocol. The server would look up the session (or create it) and call `join` on that one. Broadcasts already happen inside the class, so a toggle in one session would only reach that session's clients.

- [x] Why might a database or session store be needed in a production version?

Memory is lost when the server restarts or crashes. It also cannot be shared: with several servers behind a load balancer, a tab on server 1 would never see a change made on server 2, and each server would have its own bookmarks. A database or a session store such as Redis keeps the state across restarts and lets all servers read and write the same data. A production app would also want persistence, backups and a record of who changed what.

---

## Demo 6 — Live bookmark updates

### Required task

- [x] Send a bookmark toggle from one browser to the server. Update the in-memory set and broadcast the new bookmark set to every connected client. Demonstrate the change appearing in a second tab without a reload.

Clicking a star calls `toggleBookmark` from `useBookmarks()`. That sends `{ type: "toggle-bookmark", evidenceId }` over the WebSocket (`LiveSessionContext.tsx`). The server validates it, then `WorkspaceSession.toggleBookmark` adds the id to the `Set` or removes it, and broadcasts `{ type: "bookmarks-updated", bookmarks: [...] }` with the complete set to every connected client, including the sender. The client replaces `sharedBookmarks` with that set, and `BookmarksProvider` derives `isBookmarked` from it. The Evidence cards, the Workspace list and the Dashboard count all read from there. Because of this, bookmarks are no longer saved in `localStorage`: the server's set is the only copy.

Demonstration with two tabs on the Evidence page: I click a star in tab 1, and the same star turns yellow in tab 2 without a reload. When I click another star in tab 2, tab 1 updates. The Workspace page in either tab lists exactly the bookmarked items. When I reload a tab, it gets the same set back from the server through `workspace-state`.

### Questions

- [x] Trace one toggle from the button click through the client message, server update, broadcast, and React state update.

1. I click the star in `EvidenceCard`. Its click handler calls `toggleBookmark("E07")` from `useBookmarks()`.
2. `BookmarksProvider` passes that on to `toggleBookmark` of the live session, which checks that the socket is open and sends `{"type":"toggle-bookmark","evidenceId":"E07"}`. Nothing changes on screen yet.
3. On the server, the socket's `message` handler calls `parseClientMessage` (validation), and then `session.toggleBookmark("E07")`. That adds `E07` to the `Set`, or removes it if it was there.
4. `#broadcast` sends `{"type":"bookmarks-updated","bookmarks":[...]}` with the whole set to every open socket, including mine.
5. In each tab, `socket.onmessage` parses it, the `switch` reaches `case "bookmarks-updated"`, and `setSharedBookmarks(message.bookmarks)` stores the new set.
6. React re-renders `LiveSessionProvider`. `BookmarksProvider` derives its value from the new set, so every component that calls `useBookmarks()` re-renders and the star is shown as filled or empty.

- [x] Why is broadcasting the complete bookmark set simpler for this small app than broadcasting a sequence of individual operations?

The complete set is a snapshot: the client just replaces its old set with it and does not have to know what came before. If a message is missed, the next snapshot fixes it, and receiving the same snapshot twice does no harm. Operations like "add E07" and "remove E03" only work if they arrive in order and none is lost, so I would need sequence numbers and a way to ask for a full resync after a gap. The set here has at most 18 ids, so the snapshot is tiny and the simplicity is worth far more than the few bytes saved.

- [x] Should the sender receive its own broadcast or update optimistically? Explain the choice.

I chose that the sender also waits for the broadcast (server-confirmed). The round trip on localhost takes a few milliseconds, so the star still feels instant, and there is nothing to undo: the screen never shows something the server did not accept (for example a rejected id, or a click while the connection is down). There is also only one code path for every tab, and when two users click at the same time the server's order wins in every tab. An optimistic update would feel faster on a slow network, but it needs reconciliation: when the server's answer arrives, the server's set has to replace my guess, and a rejected click would have to roll back visibly.

- [x] How would you reduce message size if the shared state became very large?

I would send changes instead of the full set: for example `{ type: "bookmark-changed", evidenceId, bookmarked, version }`, with a version number so a client can notice a gap and then ask for a full `request-state`. I could also batch several quick changes into one message, compress the frames (permessage-deflate), use shorter ids, or send each client only the part of the state it is looking at (for example per case or per page).

---

## Demo 7 — Why bookmarks are easy to synchronize

### Required task

- [x] Explain and demonstrate that bookmarks are set-like state: each evidence id is either present or absent. Confirm that the local React UI derives its bookmark display from the latest server-provided set.

A bookmark is only a membership fact: `E07` is in the set or it is not. There is no order, no duplicate, and no content to merge. On the server the state is a `Set<string>`, and toggling is `add` or `delete`. On the client I deliberately have no separate bookmark state: `BookmarksProvider` has no `useState` of its own. `isBookmarked(id)` is just `sharedBookmarks.includes(id)`, and `sharedBookmarks` is only ever changed by a `workspace-state` or `bookmarks-updated` message from the server. The stars, the Workspace list and the Dashboard count are all derived from that one array (and never stored separately).

Demonstration: (1) Tab 1 bookmarks one item and tab 2 bookmarks a different item at about the same time: both tabs end with both items, nothing is lost. (2) When I click a star, it does not change locally: in the console I see `[live] bookmarks-updated [...]` first, and only then does the star change. So the UI follows the server's set. (3) When the connection is down, the stars show the last known set but are disabled.

### Questions

- [x] What kind of conflict is structurally avoided when two users bookmark different evidence items?

A write-write conflict on the same data. Different ids are different members of the set, so adding `E04` does not touch `E14`. The two changes commute: it does not matter which one the server handles first, the final set is the same, so there is nothing to merge or to reject.

- [x] Why is synchronizing a set of ids simpler than synchronizing the contents of a shared text note?

In a set, every element is an independent value and one click changes exactly one element, so the intent of a user is a single clear operation and the whole state is tiny. In a shared text, two users edit overlapping parts of one big value, and the meaning of an edit depends on the position and on the edits before it (inserting at position 5 shifts everything after it). Concurrent edits need a merge algorithm (operational transformation or CRDTs), otherwise last-write-wins silently throws away somebody's words.

- [x] What happens if two users toggle the same evidence item at nearly the same time?

The server handles messages one after the other. The first toggle adds the id and the second one removes it again, so the final state is "not bookmarked", and the broadcasts make every tab show that same state. Nothing crashes and the tabs agree, but both users wanted the item bookmarked and ended up with nothing, because "toggle" sends an action ("flip") and not an intent. A message like `{ type: "set-bookmark", evidenceId, bookmarked: true }` would be idempotent and avoid this.

- [x] How could the server attach a version number if the application later needed to detect stale writes?

The server would keep a counter `version` that it increases by one on every change and send it in every `workspace-state` and `bookmarks-updated` message. A client would remember the last version it saw and send it as `baseVersion` with each change. The server compares it with its current version: if they are equal, it applies the change; if not, the client was working with stale data, so the server rejects the change and sends the current state and version. Clients can also ignore any broadcast whose version is older than the one they already have.

---

## Demo 8 — Disconnect and reconnect

### Required task

- [x] Show a visible `Live`, `Disconnected`, or `Reconnecting…` status. After a connection loss, attempt one automatic reconnect after a short delay and request the current bookmark state again.

The header shows "Live workspace: ● Live / Reconnecting… / Disconnected" on every page (`ConnectionStatus.tsx`). `LiveSessionProvider` keeps the status. When the connection closes, the status becomes `Reconnecting…` and the provider waits 2 seconds, then makes exactly one new connection attempt. When that opens, the status is `Live` again and the client sends `{ type: "request-state" }`, and the server answers with `workspace-state` (the full set). If the retry fails, the status becomes `Disconnected` and a "Try again" button appears for a manual retry. While the status is not `Live`, the star buttons are disabled.

How I tested it: I stopped the server with Ctrl+C: the status changed to `Reconnecting…`, the stars stayed visible but disabled. When I restarted the server within 2 seconds, the status went back to `Live` by itself and the set was refreshed from the server (empty, because a restart clears the memory). When I kept the server off longer, the status went to `Disconnected` with the "Try again" button, and after restarting the server, "Try again" brought it back to `Live`.

### Questions

- [x] Why must a reconnect request the current state instead of assuming the browser did not miss anything?

While the connection was down, the server and the other tabs kept working. Broadcasts sent during that time were not delivered to this tab, and the server does not replay them. A new connection starts without any history. So the set the tab still shows may be out of date (or the server may even have restarted and lost it), and the only safe thing is to ask for the complete current set and replace what I have. My server also sends the state when a connection joins, but the explicit `request-state` means the client does not depend on that detail.

- [x] What should the user see while the app is disconnected, and why should local bookmark clicks be handled deliberately during that period?

The user should see clearly that the live connection is down (`Reconnecting…` or `Disconnected`, visible on every page), the last known bookmarks (marked as possibly outdated by the disabled stars and their tooltip), and a way to retry. Clicks have to be handled deliberately because a click needs the server. If a click silently changed only the local screen, the tab would show something that the server and the other tabs do not have, and the user would believe it was saved. When the connection came back, the server's state would overwrite it. If clicks were queued, a queued "toggle" could be applied much later and flip something another user changed in the meantime. I chose the simplest safe behaviour: the stars are disabled until the connection is live again.

- [x] What would a heartbeat detect that browser `close` and `error` events might not detect promptly?

A "half-open" connection that died without any close frame: the laptop went to sleep, Wi-Fi dropped, the cable was pulled, a router or proxy dropped the connection, or the other side lost power. Nobody tells the browser, so it can keep showing `Live` for minutes until a TCP timeout happens. With a heartbeat, one side sends a ping every ~30 seconds and expects a pong. No pong within a timeout means the connection is dead, so it can be closed and reconnected. The server needs the same to remove ghost entries from the presence list. I did not implement a heartbeat, it is an optional extension.

---

## Demo 9 — Validation and security boundaries

### Required task

- [x] Validate incoming messages on the server. Reject malformed JSON, unknown message types, and bookmark ids that do not exist in the case data. Demonstrate that invalid input produces an error response or is ignored without crashing the server.

Every incoming message goes through `parseClientMessage` in `server/validateMessage.js` before anything else happens. It rejects: text that is not valid JSON, JSON that is not an object (for example `[1,2]` or `null`), unknown `type` values, `toggle-bookmark` without a string `evidenceId`, and ids that are not in `evidence.json` (the server reads the real ids from the file when it starts). On success, it builds a new object from the checked fields, so extra fields are dropped. On failure, the server logs the reason and sends back `{ type: "error", message }` to that one client only. I added that `error` member to the `ServerMessage` union in `src/shared/protocol.ts`. The server also limits a message to 1 KB (`maxPayload`): a bigger frame closes that connection with code 1009.

Demonstration in the browser console on the app page (it opens an extra raw connection that bypasses my React app):

```js
const ws = new WebSocket("ws://localhost:5173/ws");
ws.onmessage = (e) => console.log("server says:", e.data);
ws.onopen = () => {
  ws.send("{not json");
  ws.send('{"type":"hack"}');
  ws.send('{"type":"toggle-bookmark","evidenceId":"E99"}');
  ws.send('{"type":"toggle-bookmark","evidenceId":42}');
  ws.send('{"type":"request-state"}');
};
```

Each bad message gets an `error` reply (`Message is not valid JSON`, `Unknown message type`, `Unknown evidence id: E99`, `toggle-bookmark needs an evidenceId that is a string`), the valid `request-state` still gets a `workspace-state` answer, the terminal logs `[ws] rejected a message ...`, and the server keeps running. The bookmark set does not change.

### Questions

- [x] Why can the server not trust TypeScript types or the browser UI to validate a message?

TypeScript types only exist at compile time, so at runtime the data from the network is just text. And anybody can open a WebSocket to the server without my React app at all, from the browser console, a script, or a tool like Postman, and send anything. The buttons I disable and the checks in my client are only a convenience for honest users. The only code a user cannot change is the server, so the server has to check everything itself.

- [x] Without sign-in, what security boundary does validation still provide, and what does it not provide?

It provides integrity of the server and of the data: malformed or malicious input cannot crash the server or put garbage into the set (only the ids that exist in the case data can be in it, and oversized messages are refused), and unknown message types do nothing. It does not provide identity or permission: without a sign-in the server does not know who is sending, so anybody who can reach the server can send valid toggles. It also does not stop a valid request from being abused (spamming toggles needs rate limiting), does not check which website opened the connection (needs an `Origin` check), and does not give confidentiality (`ws://` is plain text, production needs `wss://`).

- [x] How could a malicious client impersonate a display name in the current design?

In my design the client cannot choose its name: the server picks it and no message carries a name, so a client cannot just send "I am Investigator-42". But the names are only random labels with no identity behind them. A malicious client could keep reconnecting until it receives a particular name (for example one that was just freed by a disconnected user), or open many connections to fill the list with names. If a future message such as `set-name` let the client send its name, impersonation would be trivial: just send somebody else's name. The fix is to take the identity from the server side (a sign-in session or cookie), never from a message.

---

## Demo 10 — Data flow and limitations

### Required task

- [x] Illustrate the complete flow for one bookmark change:

```text
button click
→ WebSocket message
→ server validation and in-memory set
→ broadcast
→ React state
→ updated bookmark UI
```

The same flow with the real files and messages (the full diagram with a sequence diagram is in `docs/live-bookmark-flow.md`):

```text
EvidenceCard.tsx            button click: toggleBookmark("E07")
        │
        ▼
BookmarksContext.tsx        passes the request on to the live session (no local state change)
        │
        ▼
LiveSessionContext.tsx      socket.send({ type: "toggle-bookmark", evidenceId: "E07" })
        │                   ───────────── WebSocket, browser → server ─────────────
        ▼
server/websocket.js         message handler -> parseClientMessage() (validateMessage.js)
        │                   rejects bad JSON, unknown types, unknown evidence ids
        ▼
workspaceSession.js         toggleBookmark: add or delete "E07" in the in-memory Set
        │
        ▼
workspaceSession.js         #broadcast({ type: "bookmarks-updated", bookmarks: [...] })
        │                   ───────────── WebSocket, server → EVERY tab ─────────────
        ▼
LiveSessionContext.tsx      onmessage -> setSharedBookmarks(message.bookmarks)
        │
        ▼
BookmarksContext.tsx        isBookmarked(id) = sharedBookmarks.includes(id)
        │
        ▼
EvidenceCard / Workspace    ★ shown in every tab (and the list and Dashboard count update)
```

- [x] Explain the limitations of the exercise.

- **Memory only:** the bookmarks, names and connections live in server memory. A restart resets them. Bookmarks are also no longer saved in the browser's `localStorage`.
- **One session:** every tab is in the same single shared session, there are no separate rooms or investigations.
- **No sign-in:** names are random labels and there is no real identity or permission. Anybody who can reach the server can change the bookmarks.
- **Only basic security:** the server validates messages and limits their size, but it does not check the `Origin`, has no rate limiting, and uses `ws://` on localhost (a production app needs `wss://`).
- **One server only:** with several servers a toggle would not reach the tabs on the other servers. That needs a shared store and a message bus.
- **Simple reconnect:** one automatic retry after 2 seconds, then a manual "Try again" button. There is no exponential backoff, no heartbeat (so crashed tabs can stay in the presence list for a while), and a reconnected tab gets a new random name.
- **Toggle semantics:** two simultaneous clicks on the same star cancel each other. There are no version numbers, no message ids and no duplicate handling.
- **Only bookmarks and presence are live:** notes, the hypothesis form and review changes are still local to each browser.
- **Evidence ids** are read from `evidence.json` once when the server starts, and I only tested it with a few tabs on localhost, without automated tests.

### Questions

- [x] Pick one step in the diagram and explain what would break if it silently stopped happening and how you would notice.

I pick the broadcast. If the server updated its set but silently stopped sending `bookmarks-updated`, the server and the browsers would drift apart: the set on the server would change, but no tab would learn about it. I would notice quickly because the sender waits for the broadcast too: when I click a star, the star does not change, even though the server log shows `message from Investigator-N: toggle-bookmark`, and the console in the browser shows no `[live] bookmarks-updated` line. A second tab would not show any change either. After a reload or a reconnect the tab would get the real set from the server (`workspace-state`), so the state would suddenly "jump". This is one reason I chose the server-confirmed update rather than the optimistic one: a missing broadcast is visible immediately and cannot hide behind a locally guessed state.

- [x] Which parts of the design would need to change for a production multiuser application, and which parts could remain?

To change:
- The in-memory state would move into a database or a session store such as Redis, so it survives restarts and can be shared.
- Several servers need a pub/sub channel (for example Redis) so that every server forwards changes to its own sockets, and a load balancer with sticky sessions.
- Real authentication and authorization: a sign-in, identity taken from the session or cookie and never from a message, a permission check for every message, an `Origin` check, and `wss://`.
- Several sessions or rooms instead of one.
- Rate limits and connection limits, stricter validation (for example with a schema library), logging and monitoring.
- More robust reconnecting: heartbeats, exponential backoff with jitter, message ids or versions to handle duplicates and old messages.

Can remain:
- The typed discriminated-union protocol in one shared file.
- The server as source of truth, with validation at the boundary.
- Broadcasting the complete set for small shared state.
- The client deriving its UI from the latest server state, and asking for the state again with `request-state` after a reconnect.
- The visible connection status, and REST for loading the case data.

---

## Optional extension questions

- [ ] How would you add live notes with an editing indicator but without building a merge algorithm?
- [ ] How would last-write-wins with a warning work for notes, and why might it be unsuitable for a long document?
- [ ] How could you add optimistic UI while still reconciling with the server's response?
- [ ] Why can messages be duplicated or appear stale across reconnects even though TCP preserves order within one connection?

## Optional extensions

- note editing indicators;
- note version numbers and conflict warnings;
- optimistic hypothesis updates;
- multiple rooms or documents;
- heartbeats and exponential backoff;
- duplicate or out-of-order message handling;
- authentication and authorization.

These are useful extension topics, but the required exercise should be completable with one WebSocket connection, one in-memory bookmark set, one presence list, and two browser tabs.
