/**
 * Semantic accessible panel with progressive section disclosure.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  const ROOT_ID = "baa-assistant-root";

  /** @type {{ path: string[], focusTarget: string|null }} */
  let viewState = { path: [], focusTarget: null };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getNode(schema, sectionId) {
    if (!sectionId) return null;
    return schema.nodesById?.[sectionId] || schema.outline?.find((n) => n.id === sectionId) || null;
  }

  function getCurrentNode(schema) {
    if (!viewState.path.length) return null;
    return getNode(schema, viewState.path[viewState.path.length - 1]);
  }

  function formatState(item) {
    const parts = [];
    const s = item.state || {};
    if (s.disabled) parts.push("disabilitato");
    if (s.readOnly) parts.push("sola lettura");
    if (s.required) parts.push("obbligatorio");
    if (s.checked === "mixed") parts.push("stato misto");
    else if (typeof s.checked === "boolean") parts.push(s.checked ? "selezionato" : "non selezionato");
    if (typeof s.selected === "boolean") parts.push(s.selected ? "selezionato nell’elenco" : "non selezionato nell’elenco");
    if (typeof s.pressed === "boolean") parts.push(s.pressed ? "premuto" : "non premuto");
    if (typeof s.expanded === "boolean") parts.push(s.expanded ? "espanso / aperto" : "compresso / chiuso");
    if (s.hasPopup) parts.push(`apre un popup (${s.hasPopup === "true" ? "menu" : s.hasPopup})`);
    if (s.invalid) parts.push("non valido / errore");
    if (s.busy) parts.push("occupato / in caricamento");
    if (s.hidden) parts.push("nascosto nel DOM o via CSS");
    if (s.value != null && s.value !== "" && item.category === "input") {
      parts.push(`valore attuale: ${s.value}`);
    }
    if (item.disclosure) {
      const p = item.disclosure.popupPresence;
      if (p === "hidden-in-dom") parts.push("contenuto del menu presente ma nascosto");
      if (p === "absent") parts.push("contenuto del menu non ancora nel DOM");
      if (p === "visible") parts.push("contenuto del menu visibile");
      if (p === "unreferenced") parts.push("menu senza aria-controls (struttura non collegata)");
    }
    return parts.length ? parts.join("; ") : "nessuno stato particolare rilevato";
  }

  function formatMenuTree(items, indent) {
    if (!items || !items.length) return "";
    const pad = "  ".repeat(indent);
    return items
      .map((m) => {
        let line = `${pad}- ${m.name || "(senza nome)"} (${m.role || "voce"}`;
        if (m.expanded === true) line += ", aperto";
        if (m.expanded === false) line += ", chiuso";
        if (m.nameStatus === "missing") line += ", nome assente";
        line += ")";
        if (m.submenu && m.submenu.length) {
          line += "\n" + formatMenuTree(m.submenu, indent + 1);
        }
        return line;
      })
      .join("\n");
  }

  function formatOptions(item) {
    if (item.options && item.options.length) {
      return item.options
        .map((o) => {
          let t = o.text || o.value || "(opzione)";
          if (o.selected) t += " (selezionata)";
          if (o.disabled) t += " (disabilitata)";
          return t;
        })
        .join("; ");
    }
    if (item.menuItems && item.menuItems.length) {
      return formatMenuTree(item.menuItems, 0);
    }
    if (item.disclosure?.targets?.length) {
      const trees = item.disclosure.targets
        .filter((t) => t.menuTree && t.menuTree.length)
        .map((t) => {
          const head = `Pannello «${t.name || t.id || "senza nome"}» (${t.presence}):`;
          return head + "\n" + formatMenuTree(t.menuTree, 0);
        });
      if (trees.length) return trees.join("\n");
    }
    return null;
  }

  function formatRelations(item) {
    const r = item.relations;
    if (!r) return "nessuna relazione ARIA rilevata";
    const parts = [];
    if (r.describedBy) parts.push(`descritto da: ${r.describedBy}`);
    if (r.controls && r.controls.length) {
      parts.push(
        "controlla: " +
          r.controls
            .map((t) => {
              const name = t.name || t.id || "(bersaglio)";
              return `${name} [${t.presence}${t.presenceReason ? `, ${t.presenceReason}` : ""}]`;
            })
            .join("; ")
      );
    }
    if (r.controlledBy && r.controlledBy.length) {
      parts.push(
        "controllato da: " +
          r.controlledBy.map((c) => c.name || c.sessionId || "(controllo)").join("; ")
      );
    }
    if (r.owns && r.owns.length) {
      parts.push("possiede: " + r.owns.map((t) => t.name || t.id).join("; "));
    }
    if (r.labelledBy && r.labelledBy.length) {
      parts.push("etichettato da: " + r.labelledBy.map((t) => t.name || t.id).join("; "));
    }
    return parts.length ? parts.join(". ") : "nessuna relazione ARIA rilevata";
  }

  function inputTypeDescription(item) {
    const type = (item.attributes?.type || "").toLowerCase();
    if (item.tagName === "textarea") return "testo multilinea";
    if (item.category === "select") return "elenco a scelta";
    if (item.category === "checkbox") return "casella di spunta";
    if (item.category === "radio") return "pulsante di opzione";
    const map = {
      text: "testo",
      email: "email",
      password: "password",
      tel: "telefono",
      url: "URL",
      number: "numero",
      search: "ricerca",
      date: "data",
      time: "ora",
      "datetime-local": "data e ora",
      month: "mese",
      week: "settimana",
      file: "file",
      range: "intervallo",
      color: "colore",
    };
    return map[type] || type || "testo";
  }

  function renderItem(item, sectionId) {
    const certainty =
      item.classificationCertainty === "inferred" || item.nameCertainty === "inferred"
        ? "inferred"
        : "certain";
    const certaintyNote =
      certainty === "inferred"
        ? `<span class="baa-badge inferred">Informazione dedotta</span>`
        : `<span class="baa-badge">Informazione certa</span>`;

    const nameBadge =
      item.nameStatus === "missing" || item.nameMissing
        ? `<span class="baa-badge inferred">Nome accessibile non determinabile</span>`
        : item.nameStatus === "inferred"
          ? `<span class="baa-badge inferred">Nome dedotto dal contesto</span>`
          : "";

    const optionsText = formatOptions(item);
    let optionsBlock = "";
    if (optionsText) {
      optionsBlock = `<div class="baa-meta"><strong>Struttura menu / opzioni nel DOM:</strong><pre class="baa-pre">${escapeHtml(optionsText)}</pre></div>`;
    } else if (item.disclosure) {
      const p = item.disclosure.popupPresence;
      if (p === "absent") {
        optionsBlock = `<p class="baa-meta"><strong>Menu collegato:</strong> non presente nel DOM (probabile caricamento dopo l’apertura). Usa «Apri menu» poi riapri l’assistente.</p>`;
      } else if (p === "hidden-in-dom") {
        optionsBlock = `<p class="baa-meta"><strong>Menu collegato:</strong> presente ma nascosto. Usa «Apri menu» per mostrarlo sulla pagina.</p>`;
      } else if (p === "unreferenced") {
        optionsBlock = `<p class="baa-meta"><strong>Menu:</strong> controllo espandibile senza aria-controls; la struttura figlia non è collegata in modo leggibile.</p>`;
      }
    } else if (item.category === "select" || item.category === "menu") {
      optionsBlock = `<p class="baa-meta"><strong>Opzioni:</strong> non presenti o non raggiungibili nel DOM in questo momento.</p>`;
    }

    const relationsSummary = formatRelations(item);
    const relationsBlock =
      relationsSummary !== "nessuna relazione ARIA rilevata"
        ? `<p class="baa-meta"><strong>Relazioni:</strong> ${escapeHtml(relationsSummary)}</p>`
        : "";

    const formBlock =
      item.form && item.form.formName
        ? `<p class="baa-meta"><strong>Form di appartenenza:</strong> ${escapeHtml(item.form.formName)}</p>`
        : item.form && item.form.formId
          ? `<p class="baa-meta"><strong>Form di appartenenza:</strong> form senza nome</p>`
          : "";

    const typeExtra =
      item.category === "input" ||
      item.category === "select" ||
      item.category === "checkbox" ||
      item.category === "radio"
        ? `<p class="baa-meta"><strong>Tipo di dato:</strong> ${escapeHtml(inputTypeDescription(item))}</p>`
        : "";

    const headingExtra =
      item.category === "heading" && item.headingLevel
        ? `<p class="baa-meta"><strong>Livello:</strong> ${item.headingLevel}</p>`
        : "";

    const detailsId = `baa-details-${escapeHtml(item.id)}`;
    const disambigId = item.disambiguator ? `baa-item-disambig-${escapeHtml(item.id)}` : "";
    const disambig = item.disambiguator
      ? `<p class="baa-meta" id="${disambigId}"><span class="baa-badge inferred">Omonimo</span> ${escapeHtml(item.disambiguator)}</p>`
      : "";

    const openLabel =
      item.disclosure && item.disclosure.expanded === true ? "Chiudi / attiva di nuovo il menu" : "Apri menu sulla pagina";
    const disclosureBtn = item.disclosure?.canActivate
      ? `<button type="button" data-action="activate-disclosure" data-element-id="${escapeHtml(item.id)}">${escapeHtml(openLabel)}</button>`
      : "";

    const nameDetail =
      item.nameStatus === "missing"
        ? "non determinabile dal DOM (nessuna etichetta, aria-label, testo o contesto certo)"
        : `${item.accessibleName || "(assente)"}${item.nameSource ? ` — fonte: ${item.nameSource}` : ""} (${item.nameCertainty || ""})`;

    return `
      <article class="baa-item" data-certainty="${certainty}" data-element-id="${escapeHtml(item.id)}" data-section-id="${escapeHtml(sectionId)}" tabindex="-1">
        <h3 id="baa-item-title-${escapeHtml(item.id)}" ${disambigId ? `aria-describedby="${disambigId}"` : ""}>${escapeHtml(item.displayName)}</h3>
        ${disambig}
        <p class="baa-meta">
          ${certaintyNote}
          ${nameBadge}
          <span class="baa-badge">${escapeHtml(item.categoryLabel || item.category)}</span>
        </p>
        <p class="baa-meta"><strong>Stato:</strong> ${escapeHtml(formatState(item))}</p>
        ${headingExtra}
        ${typeExtra}
        ${formBlock}
        ${relationsBlock}
        ${optionsBlock}
        <div class="baa-item-actions">
          <button type="button" data-action="jump" data-element-id="${escapeHtml(item.id)}">
            Vai all'elemento nella pagina
          </button>
          ${disclosureBtn}
          <button type="button" class="secondary" data-action="toggle-details" data-details-id="${detailsId}" aria-expanded="false" aria-controls="${detailsId}">
            Mostra dettagli
          </button>
        </div>
        <div class="baa-details" id="${detailsId}" hidden>
          <dl>
            <dt>Tipologia</dt><dd>${escapeHtml(item.categoryLabel)} (${escapeHtml(item.tagName)}${item.role ? `, ruolo ${escapeHtml(item.role)}` : ""})</dd>
            <dt>Nome accessibile</dt><dd>${escapeHtml(nameDetail)}</dd>
            <dt>Testo visibile</dt><dd>${escapeHtml(item.visibleText || "(nessuno)")}</dd>
            <dt>Classificazione</dt><dd>${escapeHtml(item.classificationReason || "")} (${escapeHtml(item.classificationCertainty || "")})</dd>
            <dt>Stato (dettaglio)</dt><dd>${escapeHtml(formatState(item))}</dd>
            <dt>Relazioni</dt><dd>${escapeHtml(formatRelations(item))}</dd>
          </dl>
        </div>
      </article>
    `;
  }

  function sectionSummary(node) {
    const parts = [];
    if (node.childCount) parts.push(`${node.childCount} sotto-sezioni`);
    if (node.itemCount) parts.push(`${node.itemCount} elementi`);
    if (!parts.length) parts.push("vuota");
    return parts.join(", ");
  }

  function renderSectionList(nodes, schema, heading) {
    if (!nodes.length) {
      return `<p class="baa-meta">Nessuna sezione in questo livello.</p>`;
    }
    const items = nodes
      .map((node, i) => {
        const disambig = node.disambiguator
          ? `<span class="baa-section-disambig"> — ${escapeHtml(node.disambiguator)}</span>`
          : "";
        const inferred =
          node.certainty === "inferred"
            ? `<span class="baa-badge inferred">Dedotta</span> `
            : "";
        return `
          <li>
            <button type="button" class="baa-section-btn" data-action="open-section" data-section-id="${escapeHtml(node.id)}" id="baa-outline-${escapeHtml(node.id)}">
              <span class="baa-section-btn-title">${i + 1}. ${escapeHtml(node.name)}</span>
              ${disambig}
              <span class="baa-section-btn-meta">${inferred}${escapeHtml(sectionSummary(node))}</span>
            </button>
          </li>
        `;
      })
      .join("");

    return `
      <nav class="baa-toc" aria-label="${escapeHtml(heading)}">
        <h2>${escapeHtml(heading)}</h2>
        <ol class="baa-section-list">${items}</ol>
      </nav>
    `;
  }

  function renderBreadcrumb(schema) {
    if (!viewState.path.length) return "";
    const crumbs = [`<button type="button" class="baa-crumb" data-action="go-root">Sezioni principali</button>`];
    viewState.path.forEach((id, index) => {
      const node = getNode(schema, id);
      if (!node) return;
      const isLast = index === viewState.path.length - 1;
      if (isLast) {
        crumbs.push(`<span class="baa-crumb-current" aria-current="page">${escapeHtml(node.name)}</span>`);
      } else {
        crumbs.push(
          `<button type="button" class="baa-crumb" data-action="go-path" data-path-index="${index}">${escapeHtml(node.name)}</button>`
        );
      }
    });
    return `<nav class="baa-breadcrumb" aria-label="Percorso sezioni">${crumbs.join('<span class="baa-crumb-sep" aria-hidden="true"> / </span>')}</nav>`;
  }

  function renderSectionDetail(schema, node) {
    const children = (node.childIds || [])
      .map((id) => getNode(schema, id))
      .filter(Boolean);

    const childBlock = children.length
      ? renderSectionList(children, schema, "Sotto-sezioni")
      : "";

    const contentItems = (node.items || []).filter((item) => !item.isVirtual || item.id === "baa-empty");
    // Prefer showing child sections first; items of this node next
    const itemsHtml = contentItems.map((item) => renderItem(item, node.id)).join("");

    const jumpContainer =
      node.containerElementId && schema.itemsById?.[node.containerElementId]
        ? `<p class="baa-meta"><button type="button" data-action="jump" data-element-id="${escapeHtml(node.containerElementId)}">Vai all'inizio di questa sezione nella pagina</button></p>`
        : "";

    return `
      <section class="baa-section" id="baa-section-${escapeHtml(node.id)}" aria-labelledby="baa-section-title-${escapeHtml(node.id)}" tabindex="-1">
        <h2 id="baa-section-title-${escapeHtml(node.id)}">${escapeHtml(node.name)}</h2>
        <p class="baa-meta">${escapeHtml(sectionSummary(node))}${node.disambiguator ? ` — ${escapeHtml(node.disambiguator)}` : ""}</p>
        ${jumpContainer}
        ${childBlock}
        ${
          itemsHtml
            ? `<div class="baa-section-items"><h3 class="baa-items-heading">Elementi in questa sezione</h3>${itemsHtml}</div>`
            : children.length
              ? `<p class="baa-meta">Seleziona una sotto-sezione per vedere i contenuti.</p>`
              : `<p class="baa-meta">Nessun elemento in questa sezione.</p>`
        }
      </section>
    `;
  }

  function renderBody(schema, signals) {
    let updateNote = "";
    if (signals) {
      const parts = [];
      if (signals.message) parts.push("messaggi di stato o errore");
      if (signals.menuToggle) parts.push("menu aperti/chiusi");
      if (signals.newElements) parts.push("nuovi elementi");
      if (signals.contentUpdate) parts.push("contenuti aggiornati");
      if (parts.length) {
        updateNote = `<p class="baa-meta" role="status">Aggiornamento rilevato: ${escapeHtml(parts.join(", "))}.</p>`;
      }
    }

    const current = getCurrentNode(schema);
    // If path points to a removed node after refresh, reset
    if (viewState.path.length && !current) {
      viewState.path = [];
    }

    const mainContent = current
      ? renderSectionDetail(schema, current)
      : renderSectionList(schema.outline || schema.sections || [], schema, "Sezioni principali");

    return `
      <div class="baa-intro">
        <p>
          Questa vista mostra prima le sezioni principali (${schema.sectionCount}).
          Aprine una per vedere sotto-sezioni ed elementi (${schema.itemCount} in totale).
          Non è una copia del sito.
        </p>
        <p>
          Scorciatoia: Ctrl+Shift+U. Esc torna indietro di un livello o chiude.
          Tab per muoverti, Invio per aprire una sezione.
        </p>
        ${updateNote}
      </div>
      ${renderBreadcrumb(schema)}
      <div id="baa-view-root">
        ${mainContent}
      </div>
      <p class="baa-footer-hint">
        Le voci “dedotte” non sono certe al 100%. Gli omonimi restano tutti elencati, con contesto per distinguerli.
      </p>
    `;
  }

  function renderShell(schema, signals) {
    return `
      <div class="baa-backdrop" data-action="close-backdrop" aria-hidden="true"></div>
      <div class="baa-dialog" role="dialog" aria-modal="true" aria-labelledby="baa-dialog-title" aria-describedby="baa-dialog-desc" tabindex="-1">
        <header class="baa-header">
          <h1 id="baa-dialog-title">Assistente di accessibilità</h1>
          <p id="baa-dialog-desc">Rappresentazione semplificata di: ${escapeHtml(schema.pageTitle)}</p>
        </header>
        <div class="baa-toolbar">
          <button type="button" data-action="refresh">Aggiorna analisi</button>
          <button type="button" data-action="go-root" ${viewState.path.length ? "" : "hidden"}>Torna alle sezioni</button>
          <button type="button" data-action="close">Chiudi</button>
        </div>
        <div class="baa-body">
          ${renderBody(schema, signals)}
        </div>
        <div class="baa-live" id="baa-live-region" role="status" aria-live="polite"></div>
      </div>
    `;
  }

  function restoreFocus(root, schema) {
    if (viewState.focusTarget === "section-title") {
      const node = getCurrentNode(schema);
      if (node) {
        const el = root.querySelector(`#baa-section-title-${CSS.escape(node.id)}`);
        const section = root.querySelector(`#baa-section-${CSS.escape(node.id)}`);
        (section || el)?.focus?.();
        el?.scrollIntoView?.({ block: "nearest" });
        viewState.focusTarget = null;
        return;
      }
    }
    if (viewState.focusTarget === "outline") {
      const first = root.querySelector(".baa-section-btn");
      first?.focus();
      viewState.focusTarget = null;
      return;
    }
    if (viewState.focusTarget?.startsWith("outline:")) {
      const id = viewState.focusTarget.slice("outline:".length);
      const btn = root.querySelector(`#baa-outline-${CSS.escape(id)}`);
      btn?.focus();
      viewState.focusTarget = null;
      return;
    }
    root.querySelector(".baa-dialog")?.focus();
  }

  function remountContent(root, schema, handlers, signals) {
    const body = root.querySelector(".baa-body");
    const toolbarBack = root.querySelector('[data-action="go-root"]');
    if (toolbarBack) {
      if (viewState.path.length) toolbarBack.removeAttribute("hidden");
      else toolbarBack.setAttribute("hidden", "");
    }
    if (body) {
      body.innerHTML = renderBody(schema, signals);
    }
    restoreFocus(root, schema);
  }

  function openSection(schema, sectionId, handlers, root, signals) {
    const node = getNode(schema, sectionId);
    if (!node) return;
    viewState.path = [...viewState.path, sectionId];
    viewState.focusTarget = "section-title";
    remountContent(root, schema, handlers, signals);
    announce(`Sezione aperta: ${node.name}. ${sectionSummary(node)}.`);
  }

  function goRoot(schema, handlers, root, signals) {
    viewState.path = [];
    viewState.focusTarget = "outline";
    remountContent(root, schema, handlers, signals);
    announce("Elenco sezioni principali.");
  }

  function goPathIndex(schema, index, handlers, root, signals) {
    viewState.path = viewState.path.slice(0, index + 1);
    viewState.focusTarget = "section-title";
    remountContent(root, schema, handlers, signals);
    const node = getCurrentNode(schema);
    if (node) announce(`Sezione: ${node.name}.`);
  }

  function goBack(schema, handlers, root, signals) {
    if (!viewState.path.length) return false;
    const left = viewState.path[viewState.path.length - 1];
    viewState.path = viewState.path.slice(0, -1);
    viewState.focusTarget = left ? `outline:${left}` : "outline";
    remountContent(root, schema, handlers, signals);
    if (viewState.path.length) {
      const node = getCurrentNode(schema);
      announce(node ? `Tornato a: ${node.name}.` : "Livello precedente.");
    } else {
      announce("Elenco sezioni principali.");
    }
    return true;
  }

  function bindRootEvents(root, schema, handlers, signals) {
    if (root._baaAbort) {
      root._baaAbort.abort();
    }
    const ac = new AbortController();
    root._baaAbort = ac;
    const opts = { signal: ac.signal };

    // Always read latest schema/handlers from root so refresh stays current.
    root._baaSchema = schema;
    root._baaHandlers = handlers;
    root._baaSignals = signals;

    root.addEventListener(
      "click",
      (event) => {
        const target = event.target.closest("[data-action]");
        if (!target || !root.contains(target)) return;
        const s = root._baaSchema;
        const h = root._baaHandlers;
        const sig = root._baaSignals;

        const action = target.getAttribute("data-action");
        if (action === "close" || action === "close-backdrop") {
          h.onClose?.();
          return;
        }
        if (action === "refresh") {
          h.onRefresh?.();
          return;
        }
        if (action === "jump") {
          h.onJump?.(target.getAttribute("data-element-id"));
          return;
        }
        if (action === "activate-disclosure") {
          h.onActivateDisclosure?.(target.getAttribute("data-element-id"));
          return;
        }
        if (action === "open-section") {
          openSection(s, target.getAttribute("data-section-id"), h, root, sig);
          return;
        }
        if (action === "go-root") {
          goRoot(s, h, root, sig);
          return;
        }
        if (action === "go-path") {
          const idx = Number(target.getAttribute("data-path-index"));
          goPathIndex(s, idx, h, root, sig);
          return;
        }
        if (action === "toggle-details") {
          const detailsId = target.getAttribute("data-details-id");
          const panel = root.querySelector(`#${CSS.escape(detailsId)}`);
          if (!panel) return;
          const open = panel.hasAttribute("hidden");
          if (open) {
            panel.removeAttribute("hidden");
            target.setAttribute("aria-expanded", "true");
            target.textContent = "Nascondi dettagli";
          } else {
            panel.setAttribute("hidden", "");
            target.setAttribute("aria-expanded", "false");
            target.textContent = "Mostra dettagli";
          }
        }
      },
      opts
    );

    root.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        const s = root._baaSchema;
        const h = root._baaHandlers;
        const sig = root._baaSignals;
        if (goBack(s, h, root, sig)) return;
        h.onClose?.();
      },
      opts
    );
  }

  function mount(schema, handlers, signals) {
    unmount();
    viewState = { path: [], focusTarget: null };
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("data-baa", "true");
    root.innerHTML = renderShell(schema, signals);
    document.documentElement.appendChild(root);
    // Store schema ref for re-bind after partial updates — handlers close over latest via main
    root._baaSchema = schema;
    root._baaHandlers = handlers;
    root._baaSignals = signals;
    bindRootEvents(root, schema, handlers, signals);
    root.querySelector(".baa-dialog")?.focus();
    return root;
  }

  function update(schema, handlers, signals) {
    const root = document.getElementById(ROOT_ID);
    if (!root) {
      return mount(schema, handlers, signals);
    }

    // Keep path if nodes still exist; otherwise trim
    viewState.path = viewState.path.filter((id) => getNode(schema, id));
    // Ensure path is contiguous from outline
    const validPath = [];
    for (const id of viewState.path) {
      const node = getNode(schema, id);
      if (!node) break;
      if (validPath.length === 0) {
        const inOutline = (schema.outline || []).some((n) => n.id === id);
        if (!inOutline && node.parentId) {
          // child without parents in path — rebuild from parent chain
          break;
        }
        if (!inOutline) break;
      } else {
        const parent = getNode(schema, validPath[validPath.length - 1]);
        if (!parent?.childIds?.includes(id)) break;
      }
      validPath.push(id);
    }
    // If filter broke mid-way, try parent chain for last known
    if (!validPath.length && viewState.path.length) {
      viewState.path = [];
    } else {
      viewState.path = validPath;
    }

    const prevFocusId = document.activeElement?.id || null;
    root.innerHTML = renderShell(schema, signals);
    root._baaSchema = schema;
    root._baaHandlers = handlers;
    root._baaSignals = signals;
    bindRootEvents(root, schema, handlers, signals);

    const liveNew = root.querySelector("#baa-live-region");
    if (liveNew) {
      liveNew.textContent = `Analisi aggiornata: ${schema.sectionCount} sezioni principali, ${schema.itemCount} elementi.`;
    }

    if (prevFocusId) {
      const again = root.querySelector(`#${CSS.escape(prevFocusId)}`);
      if (again) {
        again.focus();
        return root;
      }
    }
    restoreFocus(root, schema);
    return root;
  }

  function unmount() {
    const root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    viewState = { path: [], focusTarget: null };
  }

  function isMounted() {
    return Boolean(document.getElementById(ROOT_ID));
  }

  function announce(message) {
    const live = document.querySelector("#baa-assistant-root #baa-live-region");
    if (live) {
      live.textContent = "";
      requestAnimationFrame(() => {
        live.textContent = message;
      });
    }
  }

  function getViewState() {
    return { ...viewState, path: [...viewState.path] };
  }

  BAA.ui = {
    mount,
    update,
    unmount,
    isMounted,
    announce,
    getViewState,
    ROOT_ID,
  };
})(globalThis);
