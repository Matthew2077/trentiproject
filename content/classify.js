/**
 * Classification of acquired elements into accessibility categories.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  const CATEGORIES = Object.freeze({
    HEADING: "heading",
    LANDMARK: "landmark",
    MENU: "menu",
    LINK: "link",
    BUTTON: "button",
    INPUT: "input",
    SELECT: "select",
    CHECKBOX: "checkbox",
    RADIO: "radio",
    FORM: "form",
    MESSAGE: "message",
    INFORMATIVE: "informative",
    UNKNOWN: "unknown",
  });

  const LANDMARK_ROLES = new Set([
    "banner",
    "navigation",
    "main",
    "complementary",
    "contentinfo",
    "search",
    "region",
  ]);

  function categoryLabel(category) {
    const labels = {
      heading: "Intestazione",
      landmark: "Sezione / landmark",
      menu: "Menu",
      link: "Link",
      button: "Pulsante",
      input: "Campo di input",
      select: "Select / dropdown",
      checkbox: "Checkbox",
      radio: "Radio button",
      form: "Form",
      message: "Messaggio",
      informative: "Contenuto informativo",
      unknown: "Elemento non classificato",
    };
    return labels[category] || category;
  }

  function classifyElement(snapshot) {
    const role = (snapshot.role || "").toLowerCase();
    const tag = snapshot.tagName;
    const type = (snapshot.attributes.type || "").toLowerCase();
    let category = CATEGORIES.UNKNOWN;
    let certainty = "certain";
    let reason = "";

    if (
      snapshot.attributes["aria-live"] ||
      role === "alert" ||
      role === "status" ||
      role === "alertdialog"
    ) {
      category = CATEGORIES.MESSAGE;
      reason = "regione live / alert";
    } else if (role === "heading" || /^h[1-6]$/.test(tag)) {
      category = CATEGORIES.HEADING;
      reason = "heading";
    } else if (role === "form" || tag === "form") {
      category = CATEGORIES.FORM;
      reason = "form";
    } else if (
      role === "menu" ||
      role === "menubar" ||
      role === "menuitem" ||
      role === "menuitemcheckbox" ||
      role === "menuitemradio"
    ) {
      category = CATEGORIES.MENU;
      reason = "menu ARIA";
    } else if (snapshot.disclosure && (role === "button" || tag === "button" || tag === "summary" || role === "menuitem")) {
      category = CATEGORIES.MENU;
      reason = "pulsante/voce che apre un menu o pannello";
      certainty = snapshot.attributes["aria-haspopup"] || snapshot.attributes["aria-controls"] ? "certain" : "inferred";
    } else if (LANDMARK_ROLES.has(role) || ["header", "nav", "main", "aside", "footer", "section"].includes(tag)) {
      category = CATEGORIES.LANDMARK;
      reason = "landmark";
    } else if (role === "link" || (tag === "a" && snapshot.attributes.href != null)) {
      category = CATEGORIES.LINK;
      reason = "link";
    } else if (
      role === "button" ||
      tag === "button" ||
      tag === "summary" ||
      (tag === "input" && ["button", "submit", "reset", "image"].includes(type))
    ) {
      category = CATEGORIES.BUTTON;
      reason = "button";
      if (snapshot.disclosure) {
        category = CATEGORIES.MENU;
        reason = "controllo con aria-expanded/haspopup";
      }
    } else if (role === "checkbox" || (tag === "input" && type === "checkbox")) {
      category = CATEGORIES.CHECKBOX;
      reason = "checkbox";
    } else if (role === "radio" || (tag === "input" && type === "radio")) {
      category = CATEGORIES.RADIO;
      reason = "radio";
    } else if (
      role === "listbox" ||
      role === "combobox" ||
      tag === "select"
    ) {
      category = CATEGORIES.SELECT;
      reason = "select/listbox";
    } else if (
      role === "textbox" ||
      role === "searchbox" ||
      role === "spinbutton" ||
      tag === "textarea" ||
      (tag === "input" && !["hidden", "button", "submit", "reset", "image", "checkbox", "radio"].includes(type))
    ) {
      category = CATEGORIES.INPUT;
      reason = "input";
    } else if (tag === "nav") {
      category = CATEGORIES.LANDMARK;
      reason = "nav";
      // Heuristic: nav with menuitem-like children may also be menu
      if (snapshot.menuItems && snapshot.menuItems.length) {
        category = CATEGORIES.MENU;
        reason = "nav con voci di menu";
        certainty = "inferred";
      }
    } else if (
      (tag === "div" || tag === "span") &&
      (snapshot.attributes.onclick != null || snapshot.attributes.tabindex != null)
    ) {
      category = CATEGORIES.UNKNOWN;
      certainty = "inferred";
      reason = "elemento interattivo senza ruolo semantico chiaro";
    } else if (tag === "p" || tag === "article" || role === "note" || role === "img") {
      category = CATEGORIES.INFORMATIVE;
      reason = "contenuto informativo";
      certainty = snapshot.explicitRole || tag === "article" ? "certain" : "inferred";
    } else {
      category = CATEGORIES.UNKNOWN;
      certainty = "inferred";
      reason = "tipologia non determinata con certezza";
    }

    // Name certainty propagates when we inferred the name
    if (snapshot.nameCertainty === "inferred" && certainty === "certain") {
      // Keep category certain but flag name separately — already on snapshot
    }

    const nameStatus = snapshot.nameStatus || (snapshot.accessibleName ? "present" : "missing");
    let displayName = snapshot.accessibleName || "";
    if (!displayName && snapshot.visibleText && nameStatus !== "missing") {
      displayName = snapshot.visibleText;
    }
    if (!displayName) {
      displayName =
        category !== CATEGORIES.UNKNOWN
          ? `(${categoryLabel(category)} senza nome accessibile)`
          : "(elemento senza nome accessibile)";
    }

    return {
      ...snapshot,
      category,
      categoryLabel: categoryLabel(category),
      classificationCertainty: certainty,
      classificationReason: reason,
      nameStatus,
      displayName,
      nameMissing: nameStatus === "missing" && !snapshot.accessibleName,
    };
  }

  function classifyAll(elements) {
    return elements.map(classifyElement);
  }

  BAA.classify = {
    CATEGORIES,
    categoryLabel,
    classifyElement,
    classifyAll,
  };
})(globalThis);
