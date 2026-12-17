/**
 * Builds a logical page schema: sections with grouped items.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  function landmarkSectionName(item) {
    if (item.accessibleName) return item.accessibleName;
    const role = (item.role || "").toLowerCase();
    const map = {
      banner: "Intestazione pagina",
      navigation: "Navigazione",
      main: "Contenuto principale",
      complementary: "Contenuto complementare",
      contentinfo: "Piè di pagina",
      search: "Ricerca",
      form: "Modulo",
      region: "Regione",
    };
    if (map[role]) return map[role];
    if (item.tagName === "header") return "Intestazione";
    if (item.tagName === "nav") return "Navigazione";
    if (item.tagName === "main") return "Contenuto principale";
    if (item.tagName === "aside") return "Barra laterale";
    if (item.tagName === "footer") return "Piè di pagina";
    if (item.tagName === "form") return item.displayName || "Modulo";
    if (item.tagName === "section") return item.displayName || "Sezione";
    return item.displayName || "Sezione";
  }

  function isSectionContainer(item) {
    const cat = item.category;
    return (
      cat === "landmark" ||
      cat === "form" ||
      cat === "menu" ||
      (cat === "heading" && item.headingLevel && item.headingLevel <= 2)
    );
  }

  /**
   * Find which section an element belongs to by walking ancestors in the live DOM.
   */
  function findSectionIdForElement(el, sectionElToId) {
    let node = el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const sid = sectionElToId.get(node);
      if (sid) return sid;
      node = node.parentElement;
    }
    return null;
  }

  function buildSchema(pageData, classified) {
    const resolve = BAA.acquire.resolveElement;
    const sections = [];
    const sectionElToId = new WeakMap();
    const sectionById = new Map();
    const usedAsSection = new Set();

    const pageTitle = pageData.pageTitle || "Pagina senza titolo";

    // Default catch-all section
    const generalId = "section-general";
    const generalSection = {
      id: generalId,
      name: "Informazioni generali",
      source: "inferred",
      certainty: "inferred",
      containerElementId: null,
      items: [],
    };
    sections.push(generalSection);
    sectionById.set(generalId, generalSection);

    // Create sections from landmarks, forms, menus, top headings
    for (const item of classified) {
      if (!isSectionContainer(item)) continue;
      if (item.isHidden && item.category !== "message") continue;

      const el = resolve(item.id);
      if (!el) continue;

      // Headings become section anchors (name only); landmarks/forms/menus are containers
      if (item.category === "heading") {
        const sectionId = `section-${item.id}`;
        if (sectionById.has(sectionId)) continue;
        const section = {
          id: sectionId,
          name: item.displayName || item.accessibleName || "Sezione",
          source: "heading",
          certainty: item.classificationCertainty,
          containerElementId: item.id,
          headingLevel: item.headingLevel,
          items: [
            {
              ...item,
              schemaNote: "Titolo di sezione",
            },
          ],
        };
        sections.push(section);
        sectionById.set(sectionId, section);
        usedAsSection.add(item.id);
        // Associate following content until next heading of same/higher level via DOM proximity:
        // bind the heading element itself so descendants of following siblings aren't auto-bound;
        // instead we bind parent sectioning content if any.
        continue;
      }

      const sectionId = `section-${item.id}`;
      const section = {
        id: sectionId,
        name: landmarkSectionName(item),
        source: item.category,
        certainty: item.classificationCertainty,
        containerElementId: item.id,
        items: [],
      };

      // Include the container itself as first item when it is a form/menu
      if (item.category === "form" || item.category === "menu") {
        section.items.push({ ...item, schemaNote: "Contenitore sezione" });
        usedAsSection.add(item.id);
      } else if (item.category === "landmark") {
        // Landmark as structural only unless it has a useful name as item
        usedAsSection.add(item.id);
      }

      sections.push(section);
      sectionById.set(sectionId, section);
      if (el) sectionElToId.set(el, sectionId);
    }

    // Assign remaining items to nearest section container
    for (const item of classified) {
      if (usedAsSection.has(item.id)) continue;
      if (item.category === "landmark") continue;
      if (item.isHidden && item.category !== "message") continue;

      const el = resolve(item.id);
      let sectionId = null;

      if (el) {
        sectionId = findSectionIdForElement(el, sectionElToId);
      }

      // Form membership hint
      if (!sectionId && item.form && item.form.formId) {
        const candidate = `section-${item.form.formId}`;
        if (sectionById.has(candidate)) {
          sectionId = candidate;
        }
      }

      // Nearest preceding heading section (document order)
      if (!sectionId) {
        const idx = classified.indexOf(item);
        for (let i = idx - 1; i >= 0; i--) {
          const prev = classified[i];
          if (prev.category === "heading" && prev.headingLevel && prev.headingLevel <= 2) {
            const hid = `section-${prev.id}`;
            if (sectionById.has(hid)) {
              sectionId = hid;
              break;
            }
          }
          if (prev.category === "landmark" || prev.category === "form") {
            const hid = `section-${prev.id}`;
            if (sectionById.has(hid)) {
              sectionId = hid;
              break;
            }
          }
        }
      }

      const target = sectionById.get(sectionId) || generalSection;
      target.items.push(item);
    }

    // Remove empty generic noise: drop general if empty and other sections exist
    const nonEmpty = sections.filter((s) => s.items.length > 0 || s.id !== generalId);
    const finalSections = nonEmpty.length ? nonEmpty.filter((s) => s.items.length > 0 || s.source === "landmark") : sections;

    // Ensure landmark-only empty sections with no items are dropped
    const cleaned = finalSections.filter((s) => s.items.length > 0);

    // If everything was filtered, keep general with a note
    if (!cleaned.length) {
      generalSection.items.push({
        id: "baa-empty",
        category: "informative",
        categoryLabel: "Contenuto informativo",
        displayName: "Nessun elemento significativo identificato in questa pagina.",
        classificationCertainty: "certain",
        accessibleName: "Nessun elemento significativo identificato in questa pagina.",
        isVirtual: true,
      });
      cleaned.push(generalSection);
    }

    return {
      pageTitle,
      url: pageData.url,
      builtAt: Date.now(),
      sectionCount: cleaned.length,
      itemCount: cleaned.reduce((n, s) => n + s.items.length, 0),
      sections: cleaned,
    };
  }

  BAA.schema = {
    buildSchema,
    landmarkSectionName,
  };
})(globalThis);
