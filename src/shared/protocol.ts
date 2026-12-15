// The WebSocket message protocol (Exercise 7, Demo 4).
// This ONE file is the contract between the browser and the Node server. Both sides import
// these types, so renaming a field here breaks the build on both sides until both are fixed.
//
// Every message is a JSON object with a "type" field (the discriminator). Looking at "type"
// tells TypeScript, and the reader, exactly which other fields the message has.

// Messages the browser sends to the server.
export type ClientMessage =
  { type: "toggle-bookmark"; evidenceId: string } | { type: "request-state" };

// Messages the server sends to the browser.
export type ServerMessage =
  | { type: "welcome"; name: string }
  | { type: "workspace-state"; bookmarks: string[] }
  | { type: "bookmarks-updated"; bookmarks: string[] }
  | { type: "presence-updated"; names: string[] }
  // Added in Demo 9: tells ONE client that its message was rejected, and why.
  | { type: "error"; message: string };
