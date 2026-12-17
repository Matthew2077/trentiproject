/**
 * Builds a hierarchical page outline (heading-first) with lazy-friendly nodes.
 * Duplicate names are annotated, never dropped.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  function normalizeName(name) {
    return String(name || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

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

  function isPageLandmark(item) {
    if (item.category === "form" || item.category === "menu") return true;
    if (item.category !== "landmark") return false;
    const role = (item.role || "").toLowerCase();
    const tag = item.tagName;
    // Skip anonymous section/region — they inflate the outline.
    if (tag === "section" || role === "region") {
      return Boolean(item.accessibleName && item.accessibleName.trim());
    }
    return ["banner", "navigation", "main", "complementary", "contentinfo", "search"].includes(
      role
    ) || ["header", "nav", "main", "aside", "footer"].includes(tag);
  }

  function createNode(item, source) {
    const name =
      source === "heading"
        ? item.displayName || item.accessibleName || "Sezione"
        : landmarkSectionName(item);
    return {
      id: `section-${item.id}`,
      name,
      source,
      certainty: item.classificationCertainty || "certain",
      containerElementId: item.id,
      headingLevel: item.headingLevel || null,
      parentId: null,
      childIds: [],
      itemIds: [],
      items: [],
      itemCount: 0,
      childCount: 0,
      disambiguator: null,
    };
  }

  /**
   * Heading outline via document order + level stack (h1–h6).
   */
  function buildHeadingOutline(classified, nodesById) {
    const roots = [];
    /** @type {{ level: number, node: object }[]} */
    const stack = [];

    for (const item of classified) {
      if (item.category !== "heading" || !item.headingLevel) continue;
      if (item.isHidden) continue;

      const level = item.headingLevel;
      const node = createNode(item, "heading");
      nodesById.set(node.id, node);

      while (stack.length && stack[stack.length - 1].level >= level) {
        stack.pop();
      }

      if (stack.length) {
        const parent = stack[stack.length - 1].node;
        node.parentId = parent.id;
        parent.childIds.push(node.id);
      } else {
        roots.push(node);
      }

      stack.push({ level, node });
    }

    return roots;
  }

  /**
   * Assign non-heading items to the nearest preceding heading section
   * (document-order outline: content belongs to the closest heading above it).
   */
  function assignItemsByHeadingOrder(classified, nodesById, usedItemIds) {
    for (let i = 0; i < classified.length; i++) {
      const item = classified[i];
      if (usedItemIds.has(item.id)) continue;
      if (item.category === "heading") continue;
      if (item.isHidden && item.category !== "message") continue;
      // Structural landmarks are outline nodes or noise — not content items.
      if (item.category === "landmark") continue;
      if (item.category === "form" || item.category === "menu") {
        // Keep as content under the heading (interactive containers).
      }

      let ownerHeading = null;
      for (let j = i - 1; j >= 0; j--) {
        const prev = classified[j];
        if (prev.category === "heading" && prev.headingLevel && !prev.isHidden) {
          ownerHeading = prev;
          break;
        }
      }
      if (!ownerHeading) continue;

      const node = nodesById.get(`section-${ownerHeading.id}`);
      if (!node) continue;

      node.itemIds.push(item.id);
      usedItemIds.add(item.id);
    }
  }

  function addLandmarkRoots(classified, nodesById, headingRoots, usedAsLandmarkRoot) {
    const landmarkRoots = [];
    const hasHeadingOutline = headingRoots.length > 0;
    const resolve = BAA.acquire.resolveElement;

    for (const item of classified) {
      if (!isPageLandmark(item) || item.isHidden) continue;
      const role = (item.role || "").toLowerCase();
      const tag = item.tagName;

      // When a heading outline exists, skip `main` as a duplicate top-level
      // (content already grouped under headings inside main).
      if (hasHeadingOutline && (role === "main" || tag === "main")) {
        usedAsLandmarkRoot.add(item.id);
        continue;
      }

      // Skip forms/menus that sit under a heading — they stay as items there.
      // Promote to root only if not already assigned as item, or always for nav/banner/footer.
      const isChrome =
        role === "banner" ||
        role === "navigation" ||
        role === "contentinfo" ||
        role === "complementary" ||
        role === "search" ||
        ["header", "nav", "footer", "aside"].includes(tag);

      const isFormOrMenu = item.category === "form" || item.category === "menu";

      if (hasHeadingOutline && isFormOrMenu) {
        // Keep as item under heading if already assigned; else add as root
        continue;
      }

      if (!hasHeadingOutline || isChrome || isFormOrMenu) {
        const node = createNode(item, item.category === "form" || item.category === "menu" ? item.category : "landmark");
        nodesById.set(node.id, node);
        landmarkRoots.push(node);
        usedAsLandmarkRoot.add(item.id);
      }
    }

    // Assign descendants of landmark roots that were not claimed by headings
    const sectionElToId = new WeakMap();
    for (const node of landmarkRoots) {
      const el = resolve(node.containerElementId);
      if (el) sectionElToId.set(el, node.id);
    }

    return { landmarkRoots, sectionElToId };
  }

  function assignRemainingToLandmarks(classified, nodesById, sectionElToId, usedItemIds, usedAsLandmarkRoot) {
    const resolve = BAA.acquire.resolveElement;

    for (const item of classified) {
      if (usedItemIds.has(item.id)) continue;
      if (usedAsLandmarkRoot.has(item.id)) continue;
      if (item.category === "heading") continue;
      if (item.isHidden && item.category !== "message") continue;
      if (item.category === "landmark" && isPageLandmark(item)) continue;

      const el = resolve(item.id);
      let sectionId = null;
      if (el) {
        let node = el.parentElement;
        while (node && node !== document.body && node !== document.documentElement) {
          const sid = sectionElToId.get(node);
          if (sid) {
            sectionId = sid;
            break;
          }
          node = node.parentElement;
        }
      }

      if (!sectionId && item.form && item.form.formId) {
        const candidate = `section-${item.form.formId}`;
        if (nodesById.has(candidate)) sectionId = candidate;
      }

      if (!sectionId) continue;
      const target = nodesById.get(sectionId);
      if (!target) continue;
      target.itemIds.push(item.id);
      usedItemIds.add(item.id);
    }
  }

  function finalizeNodeItems(node, itemsById) {
    node.items = node.itemIds
      .map((id) => itemsById.get(id))
      .filter(Boolean)
      // Do not list the section's own heading container as a content item
      .filter((item) => item.id !== node.containerElementId);
    node.itemIds = node.items.map((i) => i.id);
    node.itemCount = node.items.length;
    node.childCount = node.childIds.length;
  }

  function annotateDuplicateNames(itemsById, nodesById) {
    const groups = new Map();

    for (const item of itemsById.values()) {
      const key = normalizeName(item.displayName);
      if (!key || key.startsWith("(")) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }

    const nameGroups = {};

    for (const [key, list] of groups.entries()) {
      nameGroups[key] = list.map((i) => i.id);
      if (list.length < 2) continue;

      list.forEach((item, index) => {
        // Find which section owns this item
        let sectionName = null;
        for (const node of nodesById.values()) {
          if (node.itemIds.includes(item.id)) {
            sectionName = node.name;
            break;
          }
        }

        const parts = [];
        if (sectionName) parts.push(`in «${sectionName}»`);
        if (item.categoryLabel) parts.push(item.categoryLabel);
        if (item.attributes?.href) {
          const href = item.attributes.href;
          parts.push(href.length > 40 ? `${href.slice(0, 37)}…` : href);
        }
        parts.push(`${index + 1} di ${list.length}`);

        item.nameOccurrence = { index: index + 1, total: list.length, key };
        item.disambiguator = parts.join(", ");
        item.duplicateKind = "distinct-same-name";
      });
    }

    // Section-level name duplicates
    const sectionNameGroups = new Map();
    for (const node of nodesById.values()) {
      const key = normalizeName(node.name);
      if (!key) continue;
      if (!sectionNameGroups.has(key)) sectionNameGroups.set(key, []);
      sectionNameGroups.get(key).push(node);
    }
    for (const [, list] of sectionNameGroups.entries()) {
      if (list.length < 2) continue;
      list.forEach((node, index) => {
        const parent = node.parentId ? nodesById.get(node.parentId) : null;
        const parts = [];
        if (parent) parts.push(`sotto «${parent.name}»`);
        if (node.source) parts.push(`origine: ${node.source}`);
        parts.push(`sezione ${index + 1} di ${list.length}`);
        node.disambiguator = parts.join(", ");
      });
    }

    return nameGroups;
  }

  function collectUnassigned(classified, usedItemIds, usedAsLandmarkRoot) {
    const orphans = [];
    for (const item of classified) {
      if (usedItemIds.has(item.id)) continue;
      if (usedAsLandmarkRoot.has(item.id)) continue;
      if (item.category === "heading") continue;
      if (item.category === "landmark") continue;
      if (item.isHidden && item.category !== "message") continue;
      orphans.push(item);
    }
    return orphans;
  }

  function buildSchema(pageData, classified) {
    const pageTitle = pageData.pageTitle || "Pagina senza titolo";
    const itemsById = new Map();
    for (const item of classified) {
      itemsById.set(item.id, item);
    }

    const nodesById = new Map();
    const usedItemIds = new Set();
    const usedAsLandmarkRoot = new Set();

    const headingRoots = buildHeadingOutline(classified, nodesById);
    // Mark heading containers as used (not content items)
    for (const node of nodesById.values()) {
      if (node.source === "heading") {
        usedItemIds.add(node.containerElementId);
      }
    }

    assignItemsByHeadingOrder(classified, nodesById, usedItemIds);

    const { landmarkRoots, sectionElToId } = addLandmarkRoots(
      classified,
      nodesById,
      headingRoots,
      usedAsLandmarkRoot
    );

    // Forms/menus under headings: if not used as roots, ensure they're in items
    for (const item of classified) {
      if (usedAsLandmarkRoot.has(item.id)) continue;
      if (usedItemIds.has(item.id)) continue;
      if (item.category !== "form" && item.category !== "menu") continue;
      // Will be assigned via landmark ancestor or orphans
    }

    assignRemainingToLandmarks(
      classified,
      nodesById,
      sectionElToId,
      usedItemIds,
      usedAsLandmarkRoot
    );

    const orphans = collectUnassigned(classified, usedItemIds, usedAsLandmarkRoot);
    let generalNode = null;
    if (orphans.length) {
      generalNode = {
        id: "section-general",
        name: "Informazioni generali",
        source: "inferred",
        certainty: "inferred",
        containerElementId: null,
        headingLevel: null,
        parentId: null,
        childIds: [],
        itemIds: orphans.map((o) => o.id),
        items: [],
        itemCount: 0,
        childCount: 0,
        disambiguator: null,
      };
      nodesById.set(generalNode.id, generalNode);
      orphans.forEach((o) => usedItemIds.add(o.id));
    }

    // Compose top-level outline: chrome landmarks first, then heading roots, then general
    const chromeOrder = (node) => {
      const item = itemsById.get(node.containerElementId);
      if (!item) return 50;
      const role = (item.role || "").toLowerCase();
      const tag = item.tagName;
      if (role === "banner" || tag === "header") return 0;
      if (role === "navigation" || tag === "nav") return 1;
      if (role === "search") return 2;
      if (node.source === "form" || node.source === "menu") return 3;
      if (role === "main" || tag === "main") return 4;
      if (role === "complementary" || tag === "aside") return 5;
      if (role === "contentinfo" || tag === "footer") return 6;
      return 40;
    };

    const outline = [
      ...landmarkRoots.sort((a, b) => chromeOrder(a) - chromeOrder(b)),
      ...headingRoots,
    ];
    if (generalNode) outline.push(generalNode);

    // If nothing at all
    if (!outline.length) {
      generalNode = {
        id: "section-general",
        name: "Informazioni generali",
        source: "inferred",
        certainty: "inferred",
        containerElementId: null,
        headingLevel: null,
        parentId: null,
        childIds: [],
        itemIds: [],
        items: [
          {
            id: "baa-empty",
            category: "informative",
            categoryLabel: "Contenuto informativo",
            displayName: "Nessun elemento significativo identificato in questa pagina.",
            classificationCertainty: "certain",
            accessibleName: "Nessun elemento significativo identificato in questa pagina.",
            isVirtual: true,
          },
        ],
        itemCount: 1,
        childCount: 0,
        disambiguator: null,
      };
      nodesById.set(generalNode.id, generalNode);
      outline.push(generalNode);
    }

    for (const node of nodesById.values()) {
      finalizeNodeItems(node, itemsById);
    }

    const nameGroups = annotateDuplicateNames(itemsById, nodesById);

    // Re-sync items arrays after disambiguator mutation
    for (const node of nodesById.values()) {
      node.items = node.itemIds.map((id) => itemsById.get(id)).filter(Boolean);
    }

    const totalItems = Array.from(nodesById.values()).reduce((n, s) => n + s.itemCount, 0);

    // Flat sections list for backward-compatible consumers (top-level only)
    const sections = outline;

    return {
      pageTitle,
      url: pageData.url,
      builtAt: Date.now(),
      sectionCount: outline.length,
      itemCount: totalItems,
      outline,
      sections,
      nodesById: Object.fromEntries(nodesById),
      itemsById: Object.fromEntries(itemsById),
      nameGroups,
    };
  }

  BAA.schema = {
    buildSchema,
    landmarkSectionName,
    normalizeName,
  };
})(globalThis);
