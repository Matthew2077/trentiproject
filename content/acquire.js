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

  const MENU_ROLES = new Set([
    "menu",
    "menubar",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "listbox",
    "tree",
    "treeitem",
    "group",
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
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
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

  /**
   * Why an element is not interactively available (for disclosure targets).
   */
  function presenceInfo(el) {
    if (!el) {
      return { presence: "absent", reason: "non presente nel DOM" };
    }
    if (el.hasAttribute("hidden")) {
      return { presence: "hidden-in-dom", reason: "attributo hidden", element: el };
    }
    if (el.getAttribute("aria-hidden") === "true") {
      return { presence: "hidden-in-dom", reason: "aria-hidden=true", element: el };
    }
    try {
      const style = window.getComputedStyle(el);
      if (style.display === "none") {
        return { presence: "hidden-in-dom", reason: "display:none", element: el };
      }
      if (style.visibility === "hidden") {
        return { presence: "hidden-in-dom", reason: "visibility:hidden", element: el };
      }
    } catch {
      // ignore
    }
    return { presence: "visible", reason: null, element: el };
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
   * Context name from a short preceding text node/element (certain only if id or label-like).
   */
  function getContextNameCandidate(el) {
    const parent = el.parentElement;
    if (!parent) return null;
    const children = Array.from(parent.children);
    const idx = children.indexOf(el);
    if (idx > 0) {
      const prev = children[idx - 1];
      if (prev.tagName === "LABEL" && !prev.htmlFor && (prev.textContent || "").trim()) {
        return {
          name: (prev.textContent || "").trim().replace(/\s+/g, " "),
          source: "label-sibling",
          certainty: "certain",
        };
      }
      if (
        (prev.tagName === "SPAN" || prev.tagName === "STRONG" || prev.tagName === "B" || prev.tagName === "P") &&
        (prev.textContent || "").trim() &&
        !prev.querySelector("input,select,textarea,button,a")
      ) {
        const text = (prev.textContent || "").trim().replace(/\s+/g, " ");
        if (text.length > 0 && text.length <= 80) {
          return {
            name: text,
            source: prev.id ? "prev-sibling-with-id" : "prev-sibling-text",
            certainty: prev.id ? "certain" : "inferred",
            labelledById: prev.id || null,
          };
        }
      }
    }

    // figcaption / aria-describedby text as weak context (inferred)
    const described = textFromIds(el.getAttribute("aria-describedby"));
    if (described && described.length <= 80) {
      return { name: described, source: "aria-describedby", certainty: "inferred" };
    }

    return null;
  }

  /**
   * Simplified accessible name (not a full AccName implementation).
   */
  function getAccessibleName(el) {
    const ariaLabel = el.getAttribute("aria-label");
    if (ariaLabel && ariaLabel.trim()) {
      return {
        name: ariaLabel.trim(),
        source: "aria-label",
        certainty: "certain",
        nameStatus: "present",
      };
    }

    const labelledBy = textFromIds(el.getAttribute("aria-labelledby"));
    if (labelledBy) {
      return {
        name: labelledBy,
        source: "aria-labelledby",
        certainty: "certain",
        nameStatus: "present",
      };
    }

    const labelText = getLabelText(el);
    if (labelText) {
      return { name: labelText, source: "label", certainty: "certain", nameStatus: "present" };
    }

    if (el.tagName === "IMG") {
      const alt = el.getAttribute("alt");
      if (alt !== null) {
        return { name: alt.trim(), source: "alt", certainty: "certain", nameStatus: "present" };
      }
    }

    if (el.tagName === "INPUT" && (el.type === "submit" || el.type === "button" || el.type === "reset")) {
      if (el.value) {
        return { name: el.value, source: "value", certainty: "certain", nameStatus: "present" };
      }
    }

    // Visible text inside control (button, link, menuitem, summary)
    const role = (el.getAttribute("role") || "").toLowerCase();
    if (
      el.tagName === "BUTTON" ||
      el.tagName === "SUMMARY" ||
      role === "button" ||
      role === "menuitem" ||
      role === "menuitemcheckbox" ||
      role === "menuitemradio" ||
      role === "tab"
    ) {
      const text = ownText(el);
      if (text) {
        return { name: text, source: "textContent", certainty: "certain", nameStatus: "present" };
      }
      // Icon-only: try img alt / svg title inside
      const img = el.querySelector("img[alt]");
      if (img && img.getAttribute("alt")?.trim()) {
        return {
          name: img.getAttribute("alt").trim(),
          source: "inner-img-alt",
          certainty: "certain",
          nameStatus: "present",
        };
      }
      const svgTitle = el.querySelector("svg title");
      if (svgTitle && (svgTitle.textContent || "").trim()) {
        return {
          name: (svgTitle.textContent || "").trim(),
          source: "svg-title",
          certainty: "inferred",
          nameStatus: "inferred",
        };
      }
    }

    if (el.tagName === "A") {
      const text = ownText(el);
      if (text) {
        return { name: text, source: "textContent", certainty: "certain", nameStatus: "present" };
      }
      const img = el.querySelector("img[alt]");
      if (img && img.getAttribute("alt")?.trim()) {
        return {
          name: img.getAttribute("alt").trim(),
          source: "inner-img-alt",
          certainty: "certain",
          nameStatus: "present",
        };
      }
    }

    if (/^H[1-6]$/.test(el.tagName)) {
      const text = (el.textContent || "").trim().replace(/\s+/g, " ");
      if (text) {
        return { name: text, source: "textContent", certainty: "certain", nameStatus: "present" };
      }
    }

    const context = getContextNameCandidate(el);
    if (context && context.certainty === "certain") {
      return {
        name: context.name,
        source: context.source,
        certainty: "certain",
        nameStatus: "present",
        labelledById: context.labelledById || null,
      };
    }

    const placeholder = el.getAttribute("placeholder");
    if (placeholder && placeholder.trim()) {
      return {
        name: placeholder.trim(),
        source: "placeholder",
        certainty: "inferred",
        nameStatus: "inferred",
      };
    }

    const title = el.getAttribute("title");
    if (title && title.trim()) {
      return {
        name: title.trim(),
        source: "title",
        certainty: "inferred",
        nameStatus: "inferred",
      };
    }

    if (context && context.certainty === "inferred") {
      return {
        name: context.name,
        source: context.source,
        certainty: "inferred",
        nameStatus: "inferred",
      };
    }

    return {
      name: "",
      source: null,
      certainty: "certain",
      nameStatus: "missing",
    };
  }

  /** Direct text without nested interactive widgets. */
  function ownText(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll("script,style,svg,noscript").forEach((n) => n.remove());
    return (clone.textContent || "").trim().replace(/\s+/g, " ");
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
      "aria-pressed",
      "aria-busy",
      "aria-live",
      "aria-atomic",
      "aria-level",
      "required",
      "disabled",
      "readonly",
      "checked",
      "placeholder",
      "title",
      "alt",
      "for",
      "open",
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
    if (el.getAttribute("aria-disabled") === "true") state.disabled = true;
    if ("readOnly" in el) state.readOnly = Boolean(el.readOnly);
    if ("required" in el) state.required = Boolean(el.required);
    if (el.getAttribute("aria-required") === "true") state.required = true;
    if ("checked" in el) state.checked = Boolean(el.checked);
    if (el.hasAttribute("aria-expanded")) {
      state.expanded = el.getAttribute("aria-expanded") === "true";
    }
    if (el.hasAttribute("aria-invalid")) {
      state.invalid = el.getAttribute("aria-invalid") !== "false";
    }
    if (el.hasAttribute("aria-checked")) {
      const v = el.getAttribute("aria-checked");
      state.checked = v === "true";
      if (v === "mixed") state.checked = "mixed";
    }
    if (el.hasAttribute("aria-selected")) {
      state.selected = el.getAttribute("aria-selected") === "true";
    }
    if (el.hasAttribute("aria-pressed")) {
      state.pressed = el.getAttribute("aria-pressed") === "true";
    }
    if (el.hasAttribute("aria-busy")) {
      state.busy = el.getAttribute("aria-busy") === "true";
    }
    if (el.hasAttribute("aria-haspopup")) {
      state.hasPopup = el.getAttribute("aria-haspopup");
    }
    if (el.tagName === "DETAILS") {
      state.expanded = Boolean(el.open);
    }
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") {
      const type = (el.type || "").toLowerCase();
      if (type !== "password") {
        state.value = el.value != null ? String(el.value) : "";
      } else {
        state.value = el.value ? "(compilato)" : "(vuoto)";
      }
    }
    state.hidden = isHidden(el);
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

  function describeTarget(id) {
    const el = document.getElementById(id);
    if (!el) {
      return { id, presence: "absent", name: null, role: null };
    }
    const nameInfo = getAccessibleName(el);
    const presence = presenceInfo(el);
    return {
      id,
      presence: presence.presence,
      presenceReason: presence.reason,
      name: nameInfo.name || el.id || null,
      role: el.getAttribute("role") || getImplicitRole(el),
      sessionId: getSessionId(el),
    };
  }

  function getRelations(el) {
    const relations = {
      describedBy: null,
      controls: [],
      owns: [],
      labelledBy: [],
      controlledBy: [],
    };

    const describedBy = textFromIds(el.getAttribute("aria-describedby"));
    if (describedBy) relations.describedBy = describedBy;

    const controls = el.getAttribute("aria-controls");
    if (controls) {
      relations.controls = controls.split(/\s+/).filter(Boolean).map(describeTarget);
    }
    const owns = el.getAttribute("aria-owns");
    if (owns) {
      relations.owns = owns.split(/\s+/).filter(Boolean).map(describeTarget);
    }
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      relations.labelledBy = labelledBy.split(/\s+/).filter(Boolean).map(describeTarget);
    }

    // Reverse: elements that aria-controls this id
    if (el.id) {
      try {
        document.querySelectorAll("[aria-controls]").forEach((ctrl) => {
          const ids = (ctrl.getAttribute("aria-controls") || "").split(/\s+/);
          if (ids.includes(el.id)) {
            const n = getAccessibleName(ctrl);
            relations.controlledBy.push({
              sessionId: getSessionId(ctrl),
              name: n.name || null,
              role: ctrl.getAttribute("role") || getImplicitRole(ctrl),
            });
          }
        });
      } catch {
        // ignore
      }
    }

    const hasAny =
      relations.describedBy ||
      relations.controls.length ||
      relations.owns.length ||
      relations.labelledBy.length ||
      relations.controlledBy.length;

    return hasAny ? relations : null;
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

  function collectMenuItemsFrom(root, depth, maxDepth) {
    if (!root || depth > maxDepth) return [];
    const items = [];
    const candidates = root.querySelectorAll(
      ':scope > [role="menuitem"], :scope > [role="menuitemcheckbox"], :scope > [role="menuitemradio"], :scope > li > [role="menuitem"], :scope > li > a, :scope > li > button, :scope > a, :scope > button, :scope > [role="group"], :scope > [role="menu"]'
    );

    const list =
      candidates.length > 0
        ? candidates
        : root.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]');

    const seen = new Set();
    Array.from(list).forEach((item) => {
      if (seen.has(item) || items.length >= 40) return;
      // Prefer direct-ish items; skip nested duplicates later
      const role = (item.getAttribute("role") || "").toLowerCase();
      if (role === "menu" || role === "group") {
        const nested = collectMenuItemsFrom(item, depth + 1, maxDepth);
        if (nested.length) {
          items.push({
            name: getAccessibleName(item).name || "(sottomenu)",
            role: role,
            depth,
            submenu: nested,
            expanded:
              item.hasAttribute("aria-expanded")
                ? item.getAttribute("aria-expanded") === "true"
                : !isHidden(item),
            presence: presenceInfo(item).presence,
          });
          nested.forEach(() => {});
        }
        return;
      }

      seen.add(item);
      const n = getAccessibleName(item);
      const hasPopup = item.getAttribute("aria-haspopup");
      const controls = item.getAttribute("aria-controls");
      let submenu = null;
      if (controls) {
        const target = document.getElementById(controls.split(/\s+/)[0]);
        if (target) {
          submenu = collectMenuItemsFrom(target, depth + 1, maxDepth);
        }
      } else {
        const childMenu = item.querySelector(':scope > [role="menu"], :scope + [role="menu"]');
        if (childMenu) {
          submenu = collectMenuItemsFrom(childMenu, depth + 1, maxDepth);
        }
      }

      items.push({
        name: n.name || ownText(item) || "(voce senza nome)",
        nameStatus: n.nameStatus || (n.name ? "present" : "missing"),
        role: role || getImplicitRole(item) || item.tagName.toLowerCase(),
        depth,
        hasPopup: hasPopup || null,
        expanded: item.hasAttribute("aria-expanded")
          ? item.getAttribute("aria-expanded") === "true"
          : null,
        presence: presenceInfo(item).presence,
        submenu: submenu && submenu.length ? submenu : null,
      });
    });

    return items;
  }

  function getMenuItems(el) {
    const role = (el.getAttribute("role") || "").toLowerCase();
    if (role !== "menu" && role !== "menubar" && el.tagName !== "NAV") {
      return null;
    }
    const items = collectMenuItemsFrom(el, 0, 3);
    return items.length ? items : null;
  }

  function isDisclosureTrigger(el) {
    if (el.hasAttribute("aria-expanded")) return true;
    if (el.hasAttribute("aria-haspopup")) return true;
    if (el.tagName === "SUMMARY") return true;
    if (el.tagName === "BUTTON" && el.getAttribute("aria-controls")) return true;
    const role = (el.getAttribute("role") || "").toLowerCase();
    if ((role === "button" || role === "menuitem") && el.getAttribute("aria-controls")) return true;
    return false;
  }

  /**
   * Build disclosure / submenu metadata for triggers.
   */
  function getDisclosure(el) {
    if (!isDisclosureTrigger(el)) return null;

    const expanded = el.hasAttribute("aria-expanded")
      ? el.getAttribute("aria-expanded") === "true"
      : el.tagName === "SUMMARY" && el.parentElement?.tagName === "DETAILS"
        ? el.parentElement.open
        : null;

    const hasPopup = el.getAttribute("aria-haspopup") || null;
    const controlIds = (el.getAttribute("aria-controls") || "").split(/\s+/).filter(Boolean);
    const targets = controlIds.map((id) => {
      const info = describeTarget(id);
      const targetEl = document.getElementById(id);
      let menuTree = null;
      if (targetEl) {
        menuTree = collectMenuItemsFrom(targetEl, 0, 3);
      }
      return {
        ...info,
        menuTree: menuTree && menuTree.length ? menuTree : null,
        itemCount: menuTree ? menuTree.length : 0,
      };
    });

    // details/summary without aria-controls
    if (!targets.length && el.tagName === "SUMMARY" && el.parentElement?.tagName === "DETAILS") {
      const details = el.parentElement;
      const menuTree = collectMenuItemsFrom(details, 0, 2);
      targets.push({
        id: details.id || null,
        presence: details.open ? "visible" : "hidden-in-dom",
        presenceReason: details.open ? null : "details chiuso",
        name: getAccessibleName(details).name || "contenuto details",
        role: "group",
        sessionId: getSessionId(details),
        menuTree: menuTree.length ? menuTree : null,
        itemCount: menuTree.length,
      });
    }

    let popupPresence = "unknown";
    if (!controlIds.length && el.tagName !== "SUMMARY") {
      popupPresence = "unreferenced";
    } else if (targets.some((t) => t.presence === "visible")) {
      popupPresence = "visible";
    } else if (targets.some((t) => t.presence === "hidden-in-dom")) {
      popupPresence = "hidden-in-dom";
    } else if (controlIds.length && targets.every((t) => t.presence === "absent")) {
      popupPresence = "absent";
    }

    return {
      kind: hasPopup || (controlIds.length ? "controls" : el.tagName === "SUMMARY" ? "details" : "expanded-only"),
      expanded,
      hasPopup,
      popupPresence,
      targets,
      canActivate: true,
    };
  }

  function isRelevant(el) {
    if (SKIP_TAGS.has(el.tagName)) return false;
    if (el.id && el.id.startsWith("baa-")) return false;
    if (el.closest && el.closest("#baa-assistant-root")) return false;

    const role = el.getAttribute("role");
    if (
      role &&
      (LANDMARK_ROLES.has(role) ||
        MENU_ROLES.has(role) ||
        role === "alert" ||
        role === "status" ||
        role === "button" ||
        role === "link" ||
        role === "checkbox" ||
        role === "radio" ||
        role === "textbox" ||
        role === "listbox" ||
        role === "combobox" ||
        role === "heading" ||
        role === "form" ||
        role === "search" ||
        role === "tab" ||
        role === "tabpanel" ||
        role === "dialog")
    ) {
      return true;
    }

    if (LANDMARK_TAGS.has(el.tagName)) return true;
    if (/^H[1-6]$/.test(el.tagName)) return true;
    if (el.tagName === "A" && el.hasAttribute("href")) return true;
    if (el.tagName === "BUTTON" || el.tagName === "SUMMARY") return true;
    if (el.tagName === "INPUT") return true;
    if (el.tagName === "SELECT") return true;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "DETAILS") return true;
    if (el.tagName === "LABEL") return false;

    if (el.hasAttribute("aria-live") || el.getAttribute("role") === "alert") return true;
    if (isDisclosureTrigger(el)) return true;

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

    const disclosure = getDisclosure(el);
    const menuItems = getMenuItems(el);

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
      nameStatus: nameInfo.nameStatus || (nameInfo.name ? "present" : "missing"),
      attributes: collectRelevantAttrs(el),
      state: getState(el),
      form: getFormOwnerInfo(el),
      relations: getRelations(el),
      options: getSelectOptions(el),
      menuItems,
      disclosure,
      headingLevel,
      isHidden: isHidden(el),
    };
  }

  function shouldRejectHiddenSubtree(node) {
    if (!isHidden(node)) return false;
    const role = (node.getAttribute("role") || "").toLowerCase();
    // Keep walking into hidden menus / dialogs so structure can be peeked when relevant;
    // still skip generic hidden chrome.
    if (MENU_ROLES.has(role) || role === "dialog" || role === "alertdialog" || role === "tree") {
      return false;
    }
    if (LANDMARK_TAGS.has(node.tagName) || node.getAttribute("role")) {
      return false;
    }
    if (node.hasAttribute("aria-live") || role === "alert") {
      return false;
    }
    return true;
  }

  function collectFromRoot(root) {
    const results = [];
    if (!root || (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE)) {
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
        if (shouldRejectHiddenSubtree(node)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (isRelevant(node)) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      },
    });

    let current = walker.currentNode;
    if (
      current &&
      current.nodeType === Node.ELEMENT_NODE &&
      isRelevant(current) &&
      current !== document.documentElement
    ) {
      if (!isHidden(current) || current.getAttribute("role") === "alert" || current.hasAttribute("aria-live")) {
        results.push(snapshotElement(current));
      }
    }

    while ((current = walker.nextNode())) {
      const role = (current.getAttribute("role") || "").toLowerCase();
      // Include hidden menu containers / menuitems for structure; schema may still filter display
      const includeHidden =
        MENU_ROLES.has(role) ||
        isDisclosureTrigger(current) ||
        role === "dialog" ||
        current.tagName === "DETAILS";
      if (isHidden(current) && !includeHidden && role !== "alert" && !current.hasAttribute("aria-live")) {
        continue;
      }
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
    isDisclosureTrigger,
    getDisclosure,
    presenceInfo,
  };
})(globalThis);
