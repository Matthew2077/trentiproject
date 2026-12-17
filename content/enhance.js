/**
 * Reversible accessibility enhancements on the original page.
 * Only adds missing accessible names when a certain source exists.
 * Never overwrites existing correct ARIA labels.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  /** @type {Map<Element, { attr: string, previous: string|null }[]>} */
  const applied = new Map();

  function recordChange(el, attr, previous) {
    if (!applied.has(el)) applied.set(el, []);
    applied.get(el).push({ attr, previous });
  }

  function setAttr(el, attr, value) {
    const previous = el.hasAttribute(attr) ? el.getAttribute(attr) : null;
    el.setAttribute(attr, value);
    recordChange(el, attr, previous);
  }

  function hasAccessibleName(el) {
    if (el.getAttribute("aria-label")?.trim()) return true;
    if (el.getAttribute("aria-labelledby")?.trim()) return true;
    if (el.tagName === "IMG" && el.hasAttribute("alt")) return true;

    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label && (label.textContent || "").trim()) return true;
    }
    if (el.closest("label")) return true;

    if (el.tagName === "BUTTON" && (el.textContent || "").trim()) return true;
    if (el.tagName === "A" && (el.textContent || "").trim()) return true;

    const type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName === "INPUT" && ["submit", "button", "reset"].includes(type) && el.value) {
      return true;
    }

    return false;
  }

  /**
   * Find a certain name candidate without inventing content.
   */
  function findCertainName(el) {
    // Visible <label> sibling without `for` that clearly precedes the control
    const parent = el.parentElement;
    if (parent) {
      const children = Array.from(parent.children);
      const idx = children.indexOf(el);
      if (idx > 0) {
        const prev = children[idx - 1];
        if (prev.tagName === "LABEL" && !prev.htmlFor && (prev.textContent || "").trim()) {
          return { name: (prev.textContent || "").trim(), reason: "label-sibling" };
        }
        if (
          (prev.tagName === "SPAN" || prev.tagName === "STRONG" || prev.tagName === "B" || prev.tagName === "P") &&
          prev.id &&
          (prev.textContent || "").trim() &&
          !prev.querySelector("input,select,textarea,button,a")
        ) {
          const text = (prev.textContent || "").trim().replace(/\s+/g, " ");
          if (text.length > 0 && text.length <= 80) {
            return { name: null, labelledBy: prev.id, reason: "prev-text-id" };
          }
        }
      }
    }

    // Inner img[alt] on icon-only button/link — certain if alt non-empty
    if (el.tagName === "BUTTON" || el.tagName === "A" || el.getAttribute("role") === "button") {
      const img = el.querySelector("img[alt]");
      const alt = img?.getAttribute("alt")?.trim();
      if (alt) {
        return { name: alt, reason: "inner-img-alt" };
      }
    }

    // placeholder / title are weaker — do not promote to aria-label automatically
    return null;
  }

  function enhanceElement(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest("#baa-assistant-root")) return false;
    // Do not overwrite existing aria-label / aria-labelledby / real labels.
    // Placeholder/title alone do not count as a correct accessible name here.
    if (el.getAttribute("aria-label")?.trim()) return false;
    if (el.getAttribute("aria-labelledby")?.trim()) return false;
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label && (label.textContent || "").trim()) return false;
    }
    if (el.closest("label")) return false;
    if (el.tagName === "BUTTON" && (el.textContent || "").trim()) return false;
    if (el.tagName === "A" && (el.textContent || "").trim()) return false;

    const interactive =
      el.tagName === "INPUT" ||
      el.tagName === "SELECT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "BUTTON" ||
      (el.tagName === "A" && el.hasAttribute("href")) ||
      el.getAttribute("role") === "button" ||
      el.getAttribute("role") === "link" ||
      el.getAttribute("role") === "textbox";

    if (!interactive) return false;

    const candidate = findCertainName(el);
    if (!candidate) return false;

    if (candidate.labelledBy) {
      setAttr(el, "aria-labelledby", candidate.labelledBy);
      return true;
    }

    if (candidate.name) {
      setAttr(el, "aria-label", candidate.name);
      return true;
    }

    return false;
  }

  function enhancePage(classified) {
    let count = 0;
    const resolve = BAA.acquire.resolveElement;
    for (const item of classified) {
      if (!["input", "select", "checkbox", "radio", "button", "link"].includes(item.category)) {
        continue;
      }
      // Skip when a certain accessible name already exists.
      // If the name is only inferred (placeholder/title), still try a certain enhancement.
      if (item.accessibleName && item.nameCertainty !== "inferred") continue;
      const el = resolve(item.id);
      if (el && enhanceElement(el)) count += 1;
    }
    return count;
  }

  function rollbackAll() {
    for (const [el, changes] of applied.entries()) {
      // Restore in reverse order
      for (let i = changes.length - 1; i >= 0; i--) {
        const { attr, previous } = changes[i];
        if (!el.isConnected) continue;
        if (previous === null) {
          el.removeAttribute(attr);
        } else {
          el.setAttribute(attr, previous);
        }
      }
    }
    applied.clear();
  }

  function ensureFocusable(el) {
    if (!el || !el.isConnected) return () => {};
    const hadTabindex = el.hasAttribute("tabindex");
    const prev = hadTabindex ? el.getAttribute("tabindex") : null;
    const focusable =
      el.tabIndex >= 0 ||
      el.tagName === "A" ||
      el.tagName === "BUTTON" ||
      el.tagName === "INPUT" ||
      el.tagName === "SELECT" ||
      el.tagName === "TEXTAREA" ||
      el.isContentEditable;

    if (!focusable) {
      el.setAttribute("tabindex", "-1");
      recordChange(el, "tabindex", prev);
      return () => {
        // rollback handled by rollbackAll; also allow immediate restore
      };
    }
    return () => {};
  }

  BAA.enhance = {
    enhancePage,
    enhanceElement,
    rollbackAll,
    ensureFocusable,
    hasAccessibleName,
  };
})(globalThis);
