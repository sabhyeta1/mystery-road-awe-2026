# Data flow: one live bookmark change (Exercise 7)

This follows **one bookmark change**, a click on the star of evidence item `E07`, from the button
to the star that turns yellow in **every** open browser tab.

## The flow

The data moves from top to bottom. The two horizontal lines are WebSocket messages.

```text
──────────────────────── BROWSER TAB 1 (the sender) ────────────────────────
    ┌──────────────────────────────────────────────────────────────────┐
    │ 1  src/react/evidence/EvidenceCard.tsx                           │
    │    the user clicks the star  ->  toggleBookmark("E07")           │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 2  src/react/state/BookmarksContext.tsx                          │
    │    passes the request on. It changes NO state here:              │
    │    the star waits for the server's answer                        │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 3  src/react/live/LiveSessionContext.tsx                         │
    │    socket.send({ type: "toggle-bookmark", evidenceId: "E07" })   │
    │    (only if the connection is open; stars are disabled otherwise)│
    └──────────────────────────────────────────────────────────────────┘
                                      │
                 WebSocket message    │   browser -> Vite proxy (/ws) -> Node server
                                      ▼
─────────────────────────── SERVER (Node, memory only) ────────────────────
    ┌──────────────────────────────────────────────────────────────────┐
    │ 4  server/websocket.js  ·  socket.on("message")                  │
    │    server/validateMessage.js  ·  parseClientMessage()            │
    │    bad JSON, unknown type, unknown evidence id  ->  error reply  │
    │    to the sender only, nothing else happens                      │
    └──────────────────────────────────────────────────────────────────┘
                                      │  valid ClientMessage
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 5  server/workspaceSession.js  ·  toggleBookmark("E07")          │
    │    the shared Set<string>: add "E07", or delete it if present    │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 6  server/workspaceSession.js  ·  #broadcast(...)                │
    │    the ONLY loop over all connected sockets                      │
    │    { type: "bookmarks-updated", bookmarks: [ ...whole set ] }    │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                 WebSocket message    │   server -> EVERY tab (including tab 1)
                                      ▼
──────────────────────── EVERY BROWSER TAB ────────────────────────────────
    ┌──────────────────────────────────────────────────────────────────┐
    │ 7  src/react/live/LiveSessionContext.tsx  ·  socket.onmessage    │
    │    switch (message.type) -> "bookmarks-updated"                  │
    │    setSharedBookmarks(message.bookmarks)   <- the React state    │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 8  src/react/state/BookmarksContext.tsx                          │
    │    isBookmarked(id) = sharedBookmarks.includes(id)               │
    │    no bookmark state of its own: everything is derived           │
    └──────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
    ┌──────────────────────────────────────────────────────────────────┐
    │ 9  WHAT IS ON SCREEN                                             │
    │    the star in the Evidence view, the Workspace list and         │
    │    the Dashboard count, in every tab                             │
    └──────────────────────────────────────────────────────────────────┘
```

## The same flow as a sequence

```text
 Tab 1 (sender)                    Server                         Tab 2
      │                               │                             │
      │ click ☆ E07                   │                             │
      │ toggle-bookmark {E07}         │                             │
      │ ────────────────────────────► │                             │
      │                               │ validate                    │
      │                               │ Set: add E07                │
      │ bookmarks-updated [E03, E07]  │ bookmarks-updated [E03, E07]│
      │ ◄──────────────────────────── │ ──────────────────────────► │
      │ setSharedBookmarks(...)       │                             │ setSharedBookmarks(...)
      │ ★ E07 shown                   │                             │ ★ E07 shown
```

## Connection lost: the same data, another path

```text
 Live ──(close event)──► Reconnecting… ──(2 s, one attempt)──► Live + request-state
                                  │
                                  └─(attempt fails)──► Disconnected ──("Try again")──► Reconnecting…
```

While the status is not `Live`, the stars are disabled and show the last known set.

## What would break if one step silently stopped

| Step | What breaks | How I would notice |
|---|---|---|
| 3 (send) | nothing reaches the server | the star never changes, the server log shows no `message from ...` line |
| 4 (validate) | an invalid message could change or crash the server | no `[ws] rejected ...` line for bad input, the set contains unknown ids |
| 5 (update set) | the server broadcasts the old set | the star never changes, although the server log shows the message |
| 6 (broadcast) | the server changes, but no tab learns it | the star does not change in any tab, no `[live] bookmarks-updated` in the console |
| 7 (React state) | messages arrive but the UI does not change | the console shows `[live] bookmarks-updated`, but the star stays the same |

## Limitations

- State lives in server memory only: a restart resets the bookmarks.
- One shared session, no sign-in: names are random labels and anybody can toggle bookmarks.
- No heartbeat, no exponential backoff, no version numbers, no handling of duplicate messages.
- Two simultaneous toggles of the same star cancel each other out (toggle sends an action, not an
  intent).
- Only bookmarks and presence are live. Notes and the hypothesis stay local to each browser.
