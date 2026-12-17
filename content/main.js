/**
 * Orchestrator: activate / deactivate the Accessibility Assistant.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});
  const MSG = global.BAA_MESSAGES || {
    TOGGLE: "BAA_TOGGLE",
    PING: "BAA_PING",
    PONG: "BAA_PONG",
  };

  // Prevent double-initialization when scripts are re-injected.
  if (BAA.__mainInitialized) {
    return;
  }
  BAA.__mainInitialized = true;

  let active = false;
  let schema = null;
  let detachNav = null;
  let lastSignals = null;

  function analyze() {
    BAA.acquire.pruneDisconnected();
    const pageData = BAA.acquire.acquirePage();
    const classified = BAA.classify.classifyAll(pageData.elements);
    schema = BAA.schema.buildSchema(pageData, classified);
    BAA.enhance.enhancePage(classified);
    BAA._lastClassified = classified;
    return schema;
  }

  function getHandlers() {
    return {
      onClose: () => deactivate(),
      onRefresh: () => {
        lastSignals = null;
        const next = analyze();
        BAA.ui.update(next, getHandlers(), null);
        BAA.ui.announce("Analisi aggiornata.");
      },
      onJump: (elementId) => {
        BAA.navigation.jumpToElement(elementId, { hidePanel: true });
      },
      onActivateDisclosure: (elementId) => {
        BAA.navigation.activateDisclosure(elementId, { hidePanel: true });
      },
    };
  }

  function onDomChange(signals) {
    if (!active) return;
    lastSignals = signals;
    const next = analyze();
    BAA.ui.update(next, getHandlers(), signals);
  }

  function activate() {
    if (active) return;
    active = true;

    // If panel was only hidden after jump, restore instead of full rebuild
    if (BAA.ui.isMounted()) {
      BAA.navigation.showPanelAgain();
      return;
    }

    const next = analyze();
    const root = BAA.ui.mount(next, getHandlers(), lastSignals);
    detachNav = BAA.navigation.attachKeyboardNavigation(root);
    BAA.observe.start(onDomChange);
    BAA.ui.announce(
      `Assistente attivato. Pagina: ${next.pageTitle}. ${next.sectionCount} sezioni principali. Apri una sezione per i dettagli.`
    );
  }

  function deactivate() {
    if (!active && !BAA.ui.isMounted()) return;
    active = false;
    BAA.observe.stop();
    if (detachNav) {
      detachNav();
      detachNav = null;
    }
    BAA.ui.unmount();
    BAA.enhance.rollbackAll();
    schema = null;
    lastSignals = null;
  }

  function toggle() {
    // If mounted but hidden after jump, treat as inactive for UX: reopen
    const root = document.getElementById(BAA.ui.ROOT_ID);
    if (root && root.style.display === "none") {
      active = true;
      BAA.navigation.showPanelAgain();
      BAA.ui.announce("Assistente riaperto.");
      return;
    }

    if (active || BAA.ui.isMounted()) {
      deactivate();
    } else {
      activate();
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === MSG.PING || message.type === "BAA_PING") {
      sendResponse({ type: MSG.PONG || "BAA_PONG" });
      return true;
    }

    if (message.type === MSG.TOGGLE || message.type === "BAA_TOGGLE") {
      try {
        toggle();
        sendResponse({ ok: true, active });
      } catch (error) {
        console.error("[BAA] toggle error:", error);
        sendResponse({ ok: false, error: String(error) });
      }
      return true;
    }
  });

  BAA.controller = {
    activate,
    deactivate,
    toggle,
    analyze,
    isActive: () => active,
    getSchema: () => schema,
  };
})(globalThis);
