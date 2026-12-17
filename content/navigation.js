/**
 * Keyboard navigation helpers and jump-to-original-element.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  /**
   * Move focus and viewport to the original page element.
   * Temporarily adds tabindex=-1 when needed (tracked by enhance for rollback).
   */
  function jumpToElement(elementId, options = {}) {
    const { hidePanel = true } = options;
    const el = BAA.acquire.resolveElement(elementId);
    if (!el) {
      BAA.ui.announce("Elemento non più presente nella pagina.");
      return false;
    }

    BAA.enhance.ensureFocusable(el);

    if (hidePanel && BAA.ui.isMounted()) {
      // Keep root in DOM but hide visually so screen reader lands on page content.
      // Full close is handled by toggle; here we temporarily set aria-hidden and inert-like behavior.
      const root = document.getElementById(BAA.ui.ROOT_ID);
      if (root) {
        root.style.display = "none";
        root.setAttribute("aria-hidden", "true");
      }
    }

    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });

    try {
      el.focus({ preventScroll: true });
    } catch {
      // some elements may still refuse focus
    }

    // Brief visual cue without permanent style changes on the site
    const prevOutline = el.style.outline;
    const prevOffset = el.style.outlineOffset;
    el.style.outline = "3px solid #c4a35a";
    el.style.outlineOffset = "2px";
    setTimeout(() => {
      el.style.outline = prevOutline;
      el.style.outlineOffset = prevOffset;
    }, 2000);

    BAA.ui.announce(
      `Focus spostato su: ${el.getAttribute("aria-label") || el.textContent?.trim()?.slice(0, 80) || el.tagName}. ` +
        "Premi Ctrl+Shift+U per riaprire l'assistente."
    );

    return true;
  }

  /**
   * Focus trap / arrow navigation within the assistant dialog.
   */
  function attachKeyboardNavigation(root) {
    if (!root) return () => {};

    function getFocusable() {
      return Array.from(
        root.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null || el === root.querySelector(".baa-dialog"));
    }

    function onKeyDown(event) {
      if (!root.isConnected) return;
      if (root.style.display === "none") return;

      const dialog = root.querySelector(".baa-dialog");
      if (!dialog) return;

      if (event.key === "Tab") {
        const focusable = getFocusable();
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }

      // Arrow keys move between section buttons or item articles
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const sectionBtns = Array.from(root.querySelectorAll(".baa-section-btn"));
        const items = Array.from(root.querySelectorAll(".baa-item"));
        const list = sectionBtns.length ? sectionBtns : items;
        if (!list.length) return;

        let index = list.indexOf(document.activeElement);
        if (index < 0) {
          const wrap = document.activeElement?.closest?.(".baa-item");
          index = wrap ? items.indexOf(wrap) : -1;
          if (index >= 0 && !sectionBtns.length) {
            // using items list
          } else if (sectionBtns.length) {
            index = -1;
          }
        }

        if (event.key === "ArrowDown") {
          index = Math.min(list.length - 1, index + 1);
        } else {
          index = Math.max(0, index <= 0 ? 0 : index - 1);
        }
        event.preventDefault();
        list[index].focus();
      }
    }

    root.addEventListener("keydown", onKeyDown);
    return () => root.removeEventListener("keydown", onKeyDown);
  }

  function showPanelAgain() {
    const root = document.getElementById(BAA.ui.ROOT_ID);
    if (!root) return false;
    root.style.display = "";
    root.removeAttribute("aria-hidden");
    root.querySelector(".baa-dialog")?.focus();
    return true;
  }

  /**
   * Activate a disclosure control on the page (menu / expanded panel).
   * Uses a real click so site handlers run; does not submit forms.
   */
  function activateDisclosure(elementId, options = {}) {
    const { hidePanel = true } = options;
    const el = BAA.acquire.resolveElement(elementId);
    if (!el) {
      BAA.ui.announce("Controllo non più presente nella pagina.");
      return false;
    }

    if (el.tagName === "INPUT" && (el.type === "submit" || el.type === "image")) {
      BAA.ui.announce("Azione non eseguita: controllo di invio form.");
      return false;
    }

    BAA.enhance.ensureFocusable(el);

    if (hidePanel && BAA.ui.isMounted()) {
      const root = document.getElementById(BAA.ui.ROOT_ID);
      if (root) {
        root.style.display = "none";
        root.setAttribute("aria-hidden", "true");
      }
    }

    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    try {
      el.focus({ preventScroll: true });
    } catch {
      // ignore
    }

    // Prefer click — covers most site menu frameworks.
    try {
      el.click();
    } catch {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
    }

    BAA.ui.announce(
      "Menu o pannello attivato sulla pagina. Premi Ctrl+Shift+U per riaprire l'assistente e vedere l'aggiornamento."
    );
    return true;
  }

  BAA.navigation = {
    jumpToElement,
    activateDisclosure,
    attachKeyboardNavigation,
    showPanelAgain,
  };
})(globalThis);
