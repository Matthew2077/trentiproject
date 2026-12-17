/**
 * DOM acquisition: walks relevant elements and builds element snapshots.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  let nextId = 1;
  const elementToId = new WeakMap();
  const idToElement = new Map();

  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "SVG",
    "PATH",
    "META",
    "LINK",
    "HEAD",
  ]);

  const LANDMARK_ROLES = new Set([
    "banner",
    "navigation",
    "main",
    "complementary",
    "contentinfo",
    "search",
    "form",
    "region",
  ]);

  const LANDMARK_TAGS = new Set([
    "HEADER",
    "NAV",
    "MAIN",
    "ASIDE",
    "FOOTER",
    "SECTION",
    "FORM",
  ]);

  function getSessionId(el) {
    let id = elementToId.get(el);
    if (!id) {
      id = `baa-${nextId++}`;
      elementToId.set(el, id);
      idToElement.set(id, el);
    }
    return id;
  }

  function resolveElement(id) {
    const el = idToElement.get(id);
    if (!el || !el.isConnected) {
      idToElement.delete(id);
      return null;
    }
    return el;
  }

  function clearRegistry() {
    idToElement.clear();
    nextId = 1;
  }

  function pruneDisconnected() {
    for (const [id, el] of idToElement.entries()) {
      if (!el.isConnected) {
        idToElement.delete(id);
      }
    }
  }

  function isHidden(el) {
    if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") {
      return true;
    }
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function getImplicitRole(el) {
    const tag = el.tagName;
    const type = (el.getAttribute("type") || "").toLowerCase();

    if (tag === "A" && el.hasAttribute("href")) return "link";
    if (tag === "BUTTON") return "button";
    if (tag === "INPUT") {
      if (type === "button" || type === "submit" || type === "reset") return "button";
      if (type === "checkbox") return "checkbox";
      if (type === "radio") return "radio";
      if (type === "search") return "searchbox";
      return "textbox";
    }
    if (tag === "TEXTAREA") return "textbox";
    if (tag === "SELECT") return "listbox";
    if (tag === "H1" || tag === "H2" || tag === "H3" || tag === "H4" || tag === "H5" || tag === "H6") {
      return "heading";
    }
    if (tag === "NAV") return "navigation";
    if (tag === "MAIN") return "main";
    if (tag === "HEADER") return "banner";
    if (tag === "FOOTER") return "contentinfo";
    if (tag === "ASIDE") return "complementary";
    if (tag === "FORM") return "form";
    if (tag === "SECTION") return "region";
    if (tag === "IMG") return "img";
    if (tag === "UL" || tag === "OL") return "list";
    if (tag === "LI") return "listitem";
    return null;
  }

  function textFromIds(idRef) {
    if (!idRef) return "";
    return idRef
      .split(/\s+/)
      .map((id) => {
        const node = document.getElementById(id);
        return node ? (node.textContent || "").trim() : "";
      })
      .filter(Boolean)
      .join(" ");
  }

  function getLabelText(el) {
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) return (label.textContent || "").trim();
    }
    const wrapping = el.closest("label");
    if (wrapping) {
      const clone = wrapping.cloneNode(true);
      clone.querySelectorAll("input,select,textarea,button").forEach((n) => n.remove());
      return (clone.textContent || "").trim();
    }
    return "";
  }

  /**
   * Simplified accessible name (not a full AccName implementation).
   */
  function getAccessibleName(el) {
    const ariaLabel = el.getAttribute("aria-label");
    if (ariaLabel && ariaLabel.trim()) {
      return { name: ariaLabel.trim(), source: "aria-label", certainty: "certain" };
    }

    const labelledBy = textFromIds(el.getAttribute("aria-labelledby"));
    if (labelledBy) {
      return { name: labelledBy, source: "aria-labelledby", certainty: "certain" };
    }

    const labelText = getLabelText(el);
    if (labelText) {
      return { name: labelText, source: "label", certainty: "certain" };
    }

    if (el.tagName === "IMG") {
      const alt = el.getAttribute("alt");
      if (alt !== null) {
        return { name: alt.trim(), source: "alt", certainty: "certain" };
      }
    }

    if (el.tagName === "INPUT" && (el.type === "submit" || el.type === "button" || el.type === "reset")) {
      if (el.value) {
        return { name: el.value, source: "value", certainty: "certain" };
      }
    }

    const title = el.getAttribute("title");
    const placeholder = el.getAttribute("placeholder");

    if (el.tagName === "BUTTON" || el.getAttribute("role") === "button") {
      const text = (el.textContent || "").trim().replace(/\s+/g, " ");
      if (text) {
        return { name: text, source: "textContent", certainty: "certain" };
      }
    }

    if (el.tagName === "A") {
      const text = (el.textContent || "").trim().replace(/\s+/g, " ");
      if (text) {
        return { name: text, source: "textContent", certainty: "certain" };
      }
    }

    if (/^H[1-6]$/.test(el.tagName)) {
      const text = (el.textContent || "").trim().replace(/\s+/g, " ");
      if (text) {
        return { name: text, source: "textContent", certainty: "certain" };
      }
    }

    if (placeholder && placeholder.trim()) {
      return { name: placeholder.trim(), source: "placeholder", certainty: "inferred" };
    }

    if (title && title.trim()) {
      return { name: title.trim(), source: "title", certainty: "inferred" };
    }

    return { name: "", source: null, certainty: "certain" };
  }

  function getVisibleText(el) {
    const text = (el.textContent || "").trim().replace(/\s+/g, " ");
    if (text.length > 200) {
      return text.slice(0, 197) + "…";
    }
    return text;
  }

  function collectRelevantAttrs(el) {
    const attrs = {};
    const names = [
      "id",
      "name",
      "type",
      "href",
      "role",
      "aria-label",
      "aria-labelledby",
      "aria-describedby",
      "aria-controls",
      "aria-expanded",
      "aria-haspopup",
      "aria-invalid",
      "aria-required",
      "aria-checked",
      "aria-selected",
      "aria-live",
      "aria-atomic",
      "required",
      "disabled",
      "readonly",
      "checked",
      "placeholder",
      "title",
      "alt",
      "for",
    ];
    for (const name of names) {
      if (el.hasAttribute(name)) {
        attrs[name] = el.getAttribute(name);
      }
    }
    return attrs;
  }

  function getState(el) {
    const state = {};
    if ("disabled" in el) state.disabled = Boolean(el.disabled);
    if ("readOnly" in el) state.readOnly = Boolean(el.readOnly);
    if ("required" in el) state.required = Boolean(el.required);
    if ("checked" in el) state.checked = Boolean(el.checked);
    if (el.hasAttribute("aria-expanded")) {
      state.expanded = el.getAttribute("aria-expanded") === "true";
    }
    if (el.hasAttribute("aria-invalid")) {
      state.invalid = el.getAttribute("aria-invalid") !== "false";
    }
    if (el.hasAttribute("aria-checked")) {
      state.checked = el.getAttribute("aria-checked") === "true";
    }
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") {
      const type = (el.type || "").toLowerCase();
      if (type !== "password") {
        state.value = el.value != null ? String(el.value) : "";
      } else {
        state.value = el.value ? "(compilato)" : "(vuoto)";
      }
    }
    return state;
  }

  function getFormOwnerInfo(el) {
    const form = typeof el.form !== "undefined" ? el.form : el.closest("form");
    if (!form) return null;
    const name = getAccessibleName(form);
    return {
      formId: getSessionId(form),
      formName: name.name || form.getAttribute("name") || form.id || "",
    };
  }

  function getRelations(el) {
    const relations = {};
    const describedBy = textFromIds(el.getAttribute("aria-describedby"));
    if (describedBy) relations.describedBy = describedBy;
    const controls = el.getAttribute("aria-controls");
    if (controls) relations.controls = controls;
    const owns = el.getAttribute("aria-owns");
    if (owns) relations.owns = owns;
    return relations;
  }

  function getSelectOptions(el) {
    if (el.tagName !== "SELECT") return null;
    return Array.from(el.options).map((opt) => ({
      text: (opt.textContent || "").trim(),
      value: opt.value,
      selected: opt.selected,
      disabled: opt.disabled,
    }));
  }

  function getMenuItems(el) {
    const role = el.getAttribute("role");
    if (role !== "menu" && role !== "menubar" && el.tagName !== "NAV") {
      return null;
    }
    const items = el.querySelectorAll(
      '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], a, button'
    );
    if (!items.length) return null;
    return Array.from(items)
      .filter((item) => !isHidden(item))
      .slice(0, 50)
      .map((item) => {
        const n = getAccessibleName(item);
        return {
          name: n.name || getVisibleText(item),
          role: item.getAttribute("role") || getImplicitRole(item),
        };
      });
  }

  function isRelevant(el) {
    if (SKIP_TAGS.has(el.tagName)) return false;
    if (el.id && el.id.startsWith("baa-")) return false;
    if (el.closest && el.closest("#baa-assistant-root")) return false;

    const role = el.getAttribute("role");
    if (role && (LANDMARK_ROLES.has(role) || role === "alert" || role === "status" || role === "menu" || role === "menubar" || role === "button" || role === "link" || role === "checkbox" || role === "radio" || role === "textbox" || role === "listbox" || role === "combobox" || role === "heading" || role === "form" || role === "search")) {
      return true;
    }

    if (LANDMARK_TAGS.has(el.tagName)) return true;
    if (/^H[1-6]$/.test(el.tagName)) return true;
    if (el.tagName === "A" && el.hasAttribute("href")) return true;
    if (el.tagName === "BUTTON") return true;
    if (el.tagName === "INPUT") return true;
    if (el.tagName === "SELECT") return true;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "LABEL") return false;

    // Live regions / messages
    if (el.hasAttribute("aria-live") || el.getAttribute("role") === "alert") return true;

    // Clickable divs without role — still capture as unknown/inferred candidates
    if (
      (el.tagName === "DIV" || el.tagName === "SPAN") &&
      (el.getAttribute("onclick") != null || el.tabIndex >= 0)
    ) {
      return true;
    }

    return false;
  }

  function snapshotElement(el) {
    const explicitRole = el.getAttribute("role");
    const implicitRole = getImplicitRole(el);
    const nameInfo = getAccessibleName(el);
    const headingLevel = /^H[1-6]$/.test(el.tagName)
      ? Number(el.tagName.charAt(1))
      : explicitRole === "heading"
        ? Number(el.getAttribute("aria-level") || 0) || null
        : null;

    return {
      id: getSessionId(el),
      tagName: el.tagName.toLowerCase(),
      role: explicitRole || implicitRole,
      explicitRole: explicitRole || null,
      implicitRole,
      visibleText: getVisibleText(el),
      accessibleName: nameInfo.name,
      nameSource: nameInfo.source,
      nameCertainty: nameInfo.certainty,
      attributes: collectRelevantAttrs(el),
      state: getState(el),
      form: getFormOwnerInfo(el),
      relations: getRelations(el),
      options: getSelectOptions(el),
      menuItems: getMenuItems(el),
      headingLevel,
      isHidden: isHidden(el),
    };
  }

  function collectFromRoot(root) {
    const results = [];
    if (!root || root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
      return results;
    }

    const start = root.nodeType === Node.DOCUMENT_NODE ? root.documentElement : root;
    if (!start) return results;

    const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.id === "baa-assistant-root" || node.closest?.("#baa-assistant-root")) {
          return NodeFilter.FILTER_REJECT;
        }
        if (SKIP_TAGS.has(node.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (isHidden(node) && !LANDMARK_TAGS.has(node.tagName) && !node.getAttribute("role")) {
          // Still allow alerts that may be visually hidden but announced
          if (node.getAttribute("role") !== "alert" && !node.hasAttribute("aria-live")) {
            return NodeFilter.FILTER_REJECT;
          }
        }
        if (isRelevant(node)) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      },
    });

    let current = walker.currentNode;
    // TreeWalker starts at root; move to first match
    if (current && current.nodeType === Node.ELEMENT_NODE && isRelevant(current) && current !== document.documentElement) {
      if (!isHidden(current) || current.getAttribute("role") === "alert" || current.hasAttribute("aria-live")) {
        results.push(snapshotElement(current));
      }
    }

    while ((current = walker.nextNode())) {
      results.push(snapshotElement(current));
    }

    return results;
  }

  function acquirePage() {
    pruneDisconnected();
    const elements = collectFromRoot(document);
    return {
      pageTitle: document.title || "",
      url: location.href,
      acquiredAt: Date.now(),
      elements,
    };
  }

  function acquireSubtree(root) {
    return collectFromRoot(root);
  }

  BAA.acquire = {
    acquirePage,
    acquireSubtree,
    snapshotElement,
    getAccessibleName,
    getSessionId,
    resolveElement,
    clearRegistry,
    pruneDisconnected,
    isHidden,
    isRelevant,
  };
})(globalThis);
