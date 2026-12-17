/**
 * Builds and mounts the semantic accessible panel.
 */
(function (global) {
  const BAA = (global.BAA = global.BAA || {});

  const ROOT_ID = "baa-assistant-root";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatState(item) {
    const parts = [];
    const s = item.state || {};
    if (s.disabled) parts.push("disabilitato");
    if (s.readOnly) parts.push("sola lettura");
    if (s.required) parts.push("obbligatorio");
    if (typeof s.checked === "boolean") parts.push(s.checked ? "selezionato" : "non selezionato");
    if (typeof s.expanded === "boolean") parts.push(s.expanded ? "espanso" : "compresso");
    if (s.invalid) parts.push("non valido / errore");
    if (s.value != null && s.value !== "" && item.category === "input") {
      parts.push(`valore attuale: ${s.value}`);
    }
    return parts.length ? parts.join(", ") : "nessuno stato particolare";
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
      return item.menuItems.map((m) => m.name || "(voce)").join("; ");
    }
    return null;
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
      datetime_local: "data e ora",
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

    const optionsText = formatOptions(item);
    const optionsBlock = optionsText
      ? `<p class="baa-meta"><strong>Opzioni disponibili nel DOM:</strong> ${escapeHtml(optionsText)}</p>`
      : item.category === "select" || item.category === "menu"
        ? `<p class="baa-meta"><strong>Opzioni:</strong> non presenti nel DOM (menu o lista probabilmente chiusi).</p>`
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

    return `
      <article class="baa-item" data-certainty="${certainty}" data-element-id="${escapeHtml(item.id)}" data-section-id="${escapeHtml(sectionId)}" tabindex="-1">
        <h3 id="baa-item-title-${escapeHtml(item.id)}">${escapeHtml(item.displayName)}</h3>
        <p class="baa-meta">
          ${certaintyNote}
          <span class="baa-badge">${escapeHtml(item.categoryLabel || item.category)}</span>
        </p>
        <p class="baa-meta"><strong>Stato:</strong> ${escapeHtml(formatState(item))}</p>
        ${headingExtra}
        ${typeExtra}
        ${formBlock}
        ${optionsBlock}
        <div class="baa-item-actions">
          <button type="button" data-action="jump" data-element-id="${escapeHtml(item.id)}">
            Vai all'elemento nella pagina
          </button>
          <button type="button" class="secondary" data-action="toggle-details" data-details-id="${detailsId}" aria-expanded="false" aria-controls="${detailsId}">
            Mostra dettagli
          </button>
        </div>
        <div class="baa-details" id="${detailsId}" hidden>
          <dl>
            <dt>Tipologia</dt><dd>${escapeHtml(item.categoryLabel)} (${escapeHtml(item.tagName)}${item.role ? `, ruolo ${escapeHtml(item.role)}` : ""})</dd>
            <dt>Nome accessibile</dt><dd>${escapeHtml(item.accessibleName || "(assente)")}${item.nameSource ? ` — fonte: ${escapeHtml(item.nameSource)}` : ""}</dd>
            <dt>Testo visibile</dt><dd>${escapeHtml(item.visibleText || "(nessuno)")}</dd>
            <dt>Classificazione</dt><dd>${escapeHtml(item.classificationReason || "")} (${escapeHtml(item.classificationCertainty || "")})</dd>
            <dt>Relazioni</dt><dd>${escapeHtml(
              item.relations && Object.keys(item.relations).length
                ? JSON.stringify(item.relations)
                : "nessuna rilevata"
            )}</dd>
          </dl>
        </div>
      </article>
    `;
  }

  function renderSchema(schema, signals) {
    const toc = schema.sections
      .map(
        (s, i) =>
          `<li><a href="#baa-section-${escapeHtml(s.id)}">${i + 1}. ${escapeHtml(s.name)} (${s.items.length})</a></li>`
      )
      .join("");

    const sectionsHtml = schema.sections
      .map((section) => {
        const items = section.items.map((item) => renderItem(item, section.id)).join("");
        const sourceNote =
          section.certainty === "inferred"
            ? `<p class="baa-meta"><span class="baa-badge inferred">Sezione dedotta dal contesto</span></p>`
            : "";
        return `
          <section class="baa-section" id="baa-section-${escapeHtml(section.id)}" aria-labelledby="baa-section-title-${escapeHtml(section.id)}">
            <h2 id="baa-section-title-${escapeHtml(section.id)}">${escapeHtml(section.name)}</h2>
            ${sourceNote}
            ${items || "<p>Nessun elemento in questa sezione.</p>"}
          </section>
        `;
      })
      .join("");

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

    return `
      <div class="baa-backdrop" data-action="close-backdrop" aria-hidden="true"></div>
      <div class="baa-dialog" role="dialog" aria-modal="true" aria-labelledby="baa-dialog-title" aria-describedby="baa-dialog-desc" tabindex="-1">
        <header class="baa-header">
          <h1 id="baa-dialog-title">Assistente di accessibilità</h1>
          <p id="baa-dialog-desc">Rappresentazione semplificata di: ${escapeHtml(schema.pageTitle)}</p>
        </header>
        <div class="baa-toolbar">
          <button type="button" data-action="refresh">Aggiorna analisi</button>
          <button type="button" data-action="close">Chiudi (Esc)</button>
        </div>
        <div class="baa-body">
          <div class="baa-intro">
            <p>
              Questa vista organizza la pagina in ${schema.sectionCount} sezioni
              e ${schema.itemCount} elementi. Non è una copia del sito:
              serve a esplorare la struttura e a raggiungere gli elementi originali.
            </p>
            <p>
              Scorciatoia: Ctrl+Shift+U (o Command+Shift+U) per aprire e chiudere.
              Usa Tab per muoverti, Invio sui pulsanti per agire.
            </p>
            ${updateNote}
          </div>
          <nav class="baa-toc" aria-label="Sezioni della pagina">
            <h2>Sezioni disponibili</h2>
            <ol>${toc}</ol>
          </nav>
          ${sectionsHtml}
          <p class="baa-footer-hint">
            Le voci contrassegnate come “dedotte” non sono certe al 100%.
            L'assistente non inventa etichette quando i dati mancano.
          </p>
        </div>
        <div class="baa-live" id="baa-live-region" role="status" aria-live="polite"></div>
      </div>
    `;
  }

  function mount(schema, handlers, signals) {
    unmount();
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("data-baa", "true");
    root.innerHTML = renderSchema(schema, signals);
    document.documentElement.appendChild(root);

    const dialog = root.querySelector(".baa-dialog");
    bindRootEvents(root, handlers);

    if (dialog) {
      dialog.focus();
    }

    return root;
  }

  function update(schema, handlers, signals) {
    const root = document.getElementById(ROOT_ID);
    if (!root) {
      return mount(schema, handlers, signals);
    }
    const live = root.querySelector("#baa-live-region");
    const prevFocusId = document.activeElement?.getAttribute?.("data-element-id");
    root.innerHTML = renderSchema(schema, signals);
    bindRootEvents(root, handlers);
    if (live) {
      // re-query after rebuild
    }
    const liveNew = root.querySelector("#baa-live-region");
    if (liveNew) {
      liveNew.textContent = `Analisi aggiornata: ${schema.sectionCount} sezioni, ${schema.itemCount} elementi.`;
    }
    if (prevFocusId) {
      const again = root.querySelector(`[data-element-id="${CSS.escape(prevFocusId)}"]`);
      if (again) again.focus();
    } else {
      root.querySelector(".baa-dialog")?.focus();
    }
    return root;
  }

  function bindRootEvents(root, handlers) {
    root.addEventListener("click", (event) => {
      const target = event.target.closest("[data-action]");
      if (!target || !root.contains(target)) return;

      const action = target.getAttribute("data-action");
      if (action === "close" || action === "close-backdrop") {
        handlers.onClose?.();
        return;
      }
      if (action === "refresh") {
        handlers.onRefresh?.();
        return;
      }
      if (action === "jump") {
        const id = target.getAttribute("data-element-id");
        handlers.onJump?.(id);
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
    });

    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handlers.onClose?.();
      }
    });
  }

  function unmount() {
    const root = document.getElementById(ROOT_ID);
    if (root) root.remove();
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

  BAA.ui = {
    mount,
    update,
    unmount,
    isMounted,
    announce,
    ROOT_ID,
  };
})(globalThis);
