# Browser Accessibility Assistant

Estensione Chromium (Manifest V3) che, su richiesta, analizza il DOM della pagina corrente e mostra una **rappresentazione semplificata e accessibile** pensata per screen reader (NVDA, JAWS, VoiceOver).

Non implementa sintesi vocale: lavora a monte degli screen reader, organizzando meglio le informazioni già presenti nella pagina.

Elaborazione **interamente locale**. Nessun backend, nessuna API esterna, nessuna IA.

## Installazione locale (Chrome / Chromium / Edge)

1. Apri `chrome://extensions` (o `edge://extensions`).
2. Attiva **Modalità sviluppatore**.
3. Scegli **Carica estensione non pacchettizzata** / **Load unpacked**.
4. Seleziona la cartella del progetto (`trentiproject`), quella che contiene `manifest.json`.

### Scorciatoia

- **Windows/Linux:** `Ctrl+Shift+U`
- **macOS:** `Command+Shift+U`

Puoi anche fare clic sull’icona dell’estensione. Se la scorciatoia è già usata dal sistema, rimappala in `chrome://extensions/shortcuts`.

### Pagine `file://`

Per testare le fixture aperte come file locali, nei dettagli dell’estensione abilita **Consenti l’accesso ai file URL**. In alternativa:

```bash
cd fixtures && python3 -m http.server 8080
```

Poi apri `http://localhost:8080/`.

## Utilizzo

1. Apri una pagina web.
2. Premi `Ctrl+Shift+U` per attivare l’assistente.
3. Esplora l’elenco delle **sezioni principali**, poi aprine una per sotto-sezioni ed elementi.
4. **Esc** torna al livello precedente; dalla radice Esc (o Chiudi) disattiva l’assistente.
5. Su ogni elemento puoi:
   - **Mostra dettagli** (tipo, nome accessibile, relazioni, certezza)
   - **Vai all'elemento nella pagina** (focus e scroll sull’originale)
6. Premi di nuovo `Ctrl+Shift+U` per disattivare.

Alla disattivazione vengono ripristinate tutte le modifiche ARIA applicate dall’estensione.

## Architettura

```
manifest.json
background/service-worker.js   → comando, inject CSS/JS, messaggio TOGGLE
shared/messages.js             → costanti messaggi
content/
  acquire.js                   → acquisizione DOM + id di sessione
  classify.js                  → categorie + certainty
  schema.js                    → albero sezioni logiche
  accessible-ui.js             → pannello semantico
  navigation.js                → tastiera + jump
  enhance.js                   → ARIA reversibili sulla pagina
  observe.js                   → MutationObserver incrementale
  main.js                      → orchestratore on/off
  styles.css                   → stile solo del pannello
fixtures/                      → pagine HTML di prova
```

Gli script content sono caricati in ordine nello **isolated world** (senza bundler), esposti sul namespace `globalThis.BAA`.

### Flusso

1. La scorciatoia attiva il service worker.
2. Se necessario, vengono iniettati CSS e script nel tab attivo (`activeTab` + `scripting`).
3. Il content script analizza il DOM, classifica, costruisce lo schema e monta un dialog accessibile.
4. `MutationObserver` (con debounce) aggiorna l’analisi su cambiamenti rilevanti.
5. Il toggle spegne pannello, observer e rollback ARIA.

## Funzionalità del prototipo

| Area | Comportamento |
|------|----------------|
| Categorie | Intestazioni, landmark, menu, link, pulsanti, input, select, checkbox/radio, form, messaggi, informativi |
| Certezza | `certain` vs `inferred`; niente invenzione di etichette assenti |
| Schema | Outline a gerarchia (heading-first): sezioni principali e sotto-sezioni |
| UI | Dialog con progressive disclosure: prima le sezioni, poi i contenuti |
| Omonimi | Annotati con contesto (sezione, tipo, indice); mai eliminati solo per nome uguale |
| Navigazione | Tab, frecce, Esc per tornare indietro, jump all’originale |
| Menu | Trigger con `aria-expanded`/`haspopup`/`controls`, albero voci anche se nascosto, azione «Apri menu» |
| Dinamico | Distinzione hidden-in-DOM / assente / visibile; MutationObserver; riaprire l’assistente dopo l’apertura |
| Nomi | Contestuali certi o dedotti; badge se non determinabili (nessuna invenzione) |
| Stato / Relazioni | Expanded, popup, disabled, ecc.; relazioni ARIA in linguaggio leggibile |
| Enhance | Solo nomi accessibili mancanti con fonte certa; reversibile |

## Limitazioni conosciute

- **Accessible Name** semplificato: non replica l’algoritmo AccName completo del browser.
- **Shadow DOM** e **iframe cross-origin** non sono analizzati (solo light DOM del documento top; iframe same-origin non attraversati in questo prototipo).
- **Menu senza ARIA**: se il sito usa solo classi CSS senza `aria-expanded`/`aria-controls`, il collegamento trigger→menu può restare incompleto (`unreferenced`).
- **Menu assenti dal DOM**: «Apri menu» attiva il controllo; per vedere le nuove voci riapri l’assistente (o attendi l’aggiornamento dell’observer se il pannello resta aperto).
- **Apri menu** esegue un click reale sul controllo (necessario sui siti reali); non invia form di tipo submit.
- **Pagine speciali** (`chrome://`, Web Store, ecc.): non scriptabili.
- **SPA** con ristrutturazioni massive: l’observer riesegue un’analisi completa debounced (non un diff granulare per ogni nodo).
- **Scorciatoia** può confliggere con OS/browser.
- Elementi non focusabili: per il jump può essere aggiunto temporaneamente `tabindex="-1"` (annullato al deactivate).

## Come testare

1. Carica l’estensione e apri [`fixtures/index.html`](fixtures/index.html).
2. **form-booking.html** – verifica sezioni (nav, form, aside), campi, select, checkbox/radio, messaggi `role="alert"` / `status` dopo i pulsanti di simulazione.
3. **menu-nav.html** – attiva l’assistente a menu chiuso, poi aprilo e verifica l’aggiornamento delle voci.
4. **unlabeled.html** – controlla che i campi senza nome restino senza nome inventato; eventuali enhance solo su associazioni certe.
5. **dynamic.html** – aggiungi elementi / alert / pannello e verifica il refresh del pannello assistente.
6. Ripeti con screen reader e sola tastiera.

## Permessi

- `activeTab` – accesso temporaneo al tab quando l’utente invoca l’estensione
- `scripting` – iniezione on-demand di script e CSS

Nessun `host_permissions` globale.

## Fuori scope (voluto)

Sintesi vocale, backend/cloud/IA, connettori esterni, pubblicazione sullo store, persistenza cross-sessione.
