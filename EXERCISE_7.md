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

- [ ] Store the shared bookmark ids in server memory. Send the current state to a newly connected client after it joins. Keep the single Workspace session scoped behind a small collection of session connections rather than scattering broadcast loops through message handlers.

### Questions

- [ ] Why should the server be the source of truth for shared bookmarks instead of trusting each browser's local state?
- [ ] What is lost when the server restarts, and why is that acceptable for this exercise?
- [ ] What would need to change to support two isolated sessions instead of one?
- [ ] Why might a database or session store be needed in a production version?

---

## Demo 6 — Live bookmark updates

### Required task

- [ ] Send a bookmark toggle from one browser to the server. Update the in-memory set and broadcast the new bookmark set to every connected client. Demonstrate the change appearing in a second tab without a reload.

### Questions

- [ ] Trace one toggle from the button click through the client message, server update, broadcast, and React state update.
- [ ] Why is broadcasting the complete bookmark set simpler for this small app than broadcasting a sequence of individual operations?
- [ ] Should the sender receive its own broadcast or update optimistically? Explain the choice.
- [ ] How would you reduce message size if the shared state became very large?

---

## Demo 7 — Why bookmarks are easy to synchronize

### Required task

- [ ] Explain and demonstrate that bookmarks are set-like state: each evidence id is either present or absent. Confirm that the local React UI derives its bookmark display from the latest server-provided set.

### Questions

- [ ] What kind of conflict is structurally avoided when two users bookmark different evidence items?
- [ ] Why is synchronizing a set of ids simpler than synchronizing the contents of a shared text note?
- [ ] What happens if two users toggle the same evidence item at nearly the same time?
- [ ] How could the server attach a version number if the application later needed to detect stale writes?

---

## Demo 8 — Disconnect and reconnect

### Required task

- [ ] Show a visible `Live`, `Disconnected`, or `Reconnecting…` status. After a connection loss, attempt one automatic reconnect after a short delay and request the current bookmark state again.

### Questions

- [ ] Why must a reconnect request the current state instead of assuming the browser did not miss anything?
- [ ] What should the user see while the app is disconnected, and why should local bookmark clicks be handled deliberately during that period?
- [ ] What would a heartbeat detect that browser `close` and `error` events might not detect promptly?

---

## Demo 9 — Validation and security boundaries

### Required task

- [ ] Validate incoming messages on the server. Reject malformed JSON, unknown message types, and bookmark ids that do not exist in the case data. Demonstrate that invalid input produces an error response or is ignored without crashing the server.

### Questions

- [ ] Why can the server not trust TypeScript types or the browser UI to validate a message?
- [ ] Without sign-in, what security boundary does validation still provide, and what does it not provide?
- [ ] How could a malicious client impersonate a display name in the current design?

---

## Demo 10 — Data flow and limitations

### Required task

- [ ] Illustrate the complete flow for one bookmark change:

```text
button click
→ WebSocket message
→ server validation and in-memory set
→ broadcast
→ React state
→ updated bookmark UI
```

- [ ] Explain the limitations of the exercise.

### Questions

- [ ] Pick one step in the diagram and explain what would break if it silently stopped happening and how you would notice.
- [ ] Which parts of the design would need to change for a production multiuser application, and which parts could remain?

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
