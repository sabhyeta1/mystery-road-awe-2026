// @ts-check
// The one shared Workspace session (Exercise 7, Demos 3, 5 and 6): who is connected and which
// evidence items are bookmarked. It lives in server memory only, so restarting the server
// resets it. All sending to several clients happens in this class, so no message handler
// anywhere else needs its own broadcast loop.

import { WebSocket } from "ws";

/** @typedef {import("../src/shared/protocol").ServerMessage} ServerMessage */

/**
 * Sends one message to one client. Only an OPEN socket may be written to.
 * @param {WebSocket} socket
 * @param {ServerMessage} message
 */
function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

export class WorkspaceSession {
  // The small collection of session connections: socket -> display name, e.g. "Investigator-42".
  // This is the server's authoritative list of who is connected.
  /** @type {Map<WebSocket, string>} */
  #clients = new Map();

  // The shared bookmarks. Each evidence id is either in this set or not.
  /** @type {Set<string>} */
  #bookmarks = new Set();

  get size() {
    return this.#clients.size;
  }

  /**
   * Adds a new connection to the session and brings it up to date.
   * @param {WebSocket} socket
   * @returns {string} the display name given to this connection
   */
  join(socket) {
    const name = this.#makeUniqueName();
    this.#clients.set(socket, name);
    send(socket, { type: "welcome", name });
    this.sendState(socket);
    this.#broadcastPresence();
    return name;
  }

  /** @param {WebSocket} socket */
  leave(socket) {
    this.#clients.delete(socket);
    this.#broadcastPresence();
  }

  /**
   * Sends the complete current bookmark set to ONE client (on join, and when it asks for it).
   * @param {WebSocket} socket
   */
  sendState(socket) {
    send(socket, { type: "workspace-state", bookmarks: [...this.#bookmarks] });
  }

  /**
   * Flips one evidence id in the shared set and tells EVERY client the new complete set.
   * The caller must already have checked that the id exists (see validateMessage.js).
   * @param {string} evidenceId
   */
  toggleBookmark(evidenceId) {
    if (this.#bookmarks.has(evidenceId)) {
      this.#bookmarks.delete(evidenceId);
    } else {
      this.#bookmarks.add(evidenceId);
    }
    this.#broadcast({ type: "bookmarks-updated", bookmarks: [...this.#bookmarks] });
  }

  /**
   * Tells ONE client that its message was rejected.
   * @param {WebSocket} socket
   * @param {string} message
   */
  sendError(socket, message) {
    send(socket, { type: "error", message });
  }

  #makeUniqueName() {
    const takenNames = new Set(this.#clients.values());
    let name;
    do {
      name = "Investigator-" + (1 + Math.floor(Math.random() * 999));
    } while (takenNames.has(name));
    return name;
  }

  // The only place that loops over all clients.
  /** @param {ServerMessage} message */
  #broadcast(message) {
    for (const socket of this.#clients.keys()) {
      send(socket, message);
    }
  }

  #broadcastPresence() {
    this.#broadcast({ type: "presence-updated", names: [...this.#clients.values()] });
  }
}
