/**
 * Message constants shared between service worker and content scripts.
 * Loaded first so later scripts can read BAA_MESSAGES.
 */
const BAA_MESSAGES = Object.freeze({
  TOGGLE: "BAA_TOGGLE",
  PING: "BAA_PING",
  PONG: "BAA_PONG",
  READY: "BAA_READY",
});

// Expose on globalThis for both service worker and isolated content world.
globalThis.BAA_MESSAGES = BAA_MESSAGES;
