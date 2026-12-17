/**
 * Service worker: injects content scripts on demand and toggles the assistant.
 */

const CONTENT_SCRIPTS = [
  "shared/messages.js",
  "content/acquire.js",
  "content/classify.js",
  "content/schema.js",
  "content/enhance.js",
  "content/observe.js",
  "content/accessible-ui.js",
  "content/navigation.js",
  "content/main.js",
];

const CONTENT_CSS = ["content/styles.css"];

const injectedTabs = new Set();

chrome.tabs.onRemoved.addListener((tabId) => {
  injectedTabs.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading") {
    injectedTabs.delete(tabId);
  }
});

async function isContentReady(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      type: globalThis.BAA_MESSAGES?.PING || "BAA_PING",
    });
    return response && response.type === (globalThis.BAA_MESSAGES?.PONG || "BAA_PONG");
  } catch {
    return false;
  }
}

async function ensureInjected(tabId) {
  const ready = await isContentReady(tabId);
  if (ready) {
    injectedTabs.add(tabId);
    return;
  }

  await chrome.scripting.insertCSS({
    target: { tabId },
    files: CONTENT_CSS,
  });

  await chrome.scripting.executeScript({
    target: { tabId },
    files: CONTENT_SCRIPTS,
  });

  injectedTabs.add(tabId);
}

async function toggleAssistant(tabId) {
  await ensureInjected(tabId);
  await chrome.tabs.sendMessage(tabId, {
    type: "BAA_TOGGLE",
  });
}

async function handleToggle() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    return;
  }

  // Restricted pages cannot be scripted.
  if (
    !tab.url ||
    /^(chrome|edge|about|devtools|chrome-extension|view-source|chrome-search):/i.test(tab.url) ||
    tab.url.startsWith("https://chrome.google.com/webstore") ||
    tab.url.startsWith("https://chromewebstore.google.com")
  ) {
    console.warn("[BAA] Cannot run on this page:", tab.url);
    return;
  }

  try {
    await toggleAssistant(tab.id);
  } catch (error) {
    console.error("[BAA] Toggle failed:", error);
    injectedTabs.delete(tab.id);
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "toggle-assistant") {
    handleToggle();
  }
});

chrome.action.onClicked.addListener(() => {
  handleToggle();
});
