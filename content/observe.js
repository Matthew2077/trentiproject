/**
 * Incremental DOM monitoring via MutationObserver.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  let observer = null;
  let debounceTimer = null;
  let onUpdate = null;
  const DEBOUNCE_MS = 250;

  const WATCHED_ATTRS = [
    "aria-expanded",
    "aria-hidden",
    "aria-invalid",
    "aria-label",
    "aria-labelledby",
    "aria-describedby",
    "aria-live",
    "aria-checked",
    "aria-disabled",
    "disabled",
    "hidden",
    "class",
    "role",
    "value",
    "checked",
    "required",
  ];

  function isAssistantNode(node) {
    if (!node) return true;
    if (node.nodeType === Node.ELEMENT_NODE) {
      return node.id === "baa-assistant-root" || Boolean(node.closest?.("#baa-assistant-root"));
    }
    if (node.nodeType === Node.TEXT_NODE) {
      return Boolean(node.parentElement?.closest?.("#baa-assistant-root"));
    }
    return false;
  }

  function mutationsAffectPage(mutations) {
    for (const m of mutations) {
      if (isAssistantNode(m.target)) continue;

      if (m.type === "childList") {
        for (const n of m.addedNodes) {
          if (!isAssistantNode(n)) return true;
        }
        for (const n of m.removedNodes) {
          if (!isAssistantNode(n)) return true;
        }
      } else if (m.type === "attributes") {
        return true;
      } else if (m.type === "characterData") {
        return true;
      }
    }
    return false;
  }

  function detectSignals(mutations) {
    const signals = {
      newElements: false,
      menuToggle: false,
      contentUpdate: false,
      message: false,
    };

    for (const m of mutations) {
      if (isAssistantNode(m.target)) continue;

      if (m.type === "attributes") {
        if (m.attributeName === "aria-expanded") {
          signals.menuToggle = true;
        }
        if (
          m.attributeName === "aria-invalid" ||
          m.attributeName === "role" ||
          m.attributeName === "aria-live"
        ) {
          const role = m.target.getAttribute?.("role");
          if (role === "alert" || role === "status" || m.target.hasAttribute?.("aria-live")) {
            signals.message = true;
          }
        }
        signals.contentUpdate = true;
      }

      if (m.type === "childList") {
        for (const n of m.addedNodes) {
          if (isAssistantNode(n) || n.nodeType !== Node.ELEMENT_NODE) continue;
          signals.newElements = true;
          const el = n;
          if (
            el.getAttribute?.("role") === "alert" ||
            el.getAttribute?.("role") === "status" ||
            el.hasAttribute?.("aria-live") ||
            el.querySelector?.('[role="alert"], [role="status"], [aria-live]')
          ) {
            signals.message = true;
          }
          if (
            el.getAttribute?.("role") === "menu" ||
            el.querySelector?.('[role="menu"], [role="menuitem"]')
          ) {
            signals.menuToggle = true;
          }
        }
        if (m.removedNodes.length) {
          signals.contentUpdate = true;
        }
      }
    }

    return signals;
  }

  function scheduleUpdate(mutations) {
    if (!mutationsAffectPage(mutations)) return;
    const signals = detectSignals(mutations);
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (typeof onUpdate === "function") {
        onUpdate(signals);
      }
    }, DEBOUNCE_MS);
  }

  function start(callback) {
    stop();
    onUpdate = callback;
    observer = new MutationObserver((mutations) => scheduleUpdate(mutations));
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: WATCHED_ATTRS,
      characterData: false,
    });
  }

  function stop() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    clearTimeout(debounceTimer);
    debounceTimer = null;
    onUpdate = null;
  }

  BAA.observe = {
    start,
    stop,
  };
})(globalThis);
