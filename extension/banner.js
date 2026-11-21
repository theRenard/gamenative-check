(() => {
  const t = (key, ...args) => browser.i18n.getMessage(key, args.map(String));
  const ownerAttribute = "data-game-check-banner-owner";
  let ownsBanner = false;
  let host;
  let lookup = 0;
  let shown;
  const hostAttribute = "data-game-check-banner";
  const dismissedPages = new Set();
  let timer;
  let observedUrl = location.href;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function renderReports(section, reports, profile) {
    const { state, hasReports, summary } = reports;
    let label;
    if (state === "unknown") label = t("bannerUnknown");
    else if (state === "error") label = t("bannerNetwork");
    else if (!hasReports) label = t("noReports", profile.gpu);
    else if (!summary) label = t("missingFps");
    else if (summary.measured === 1) label = t("fpsSingle", summary.fps);
    else if (summary.recurring) label = t("fpsTypical", summary.fps, summary.count, summary.measured);
    else label = t("fpsScattered", summary.fps, summary.measured);
    section.append(element("p", label));
  }

  function removeBanner() {
    host?.remove();
    for (const duplicate of document.querySelectorAll(`[${hostAttribute}]`)) duplicate.remove();
  }

  function mount(game, pageKey) {
    removeBanner();
    const next = element("div", "");
    next.setAttribute(hostAttribute, "");
    next.style.setProperty("all", "initial", "important");
    next.style.setProperty("display", "block", "important");
    const root = next.attachShadow({ mode: "closed" });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host {
        color-scheme: light dark;
        --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
        --shell: light-dark(#eee7d6, #252b25);
        --ink: light-dark(#23291f, #f3edda);
        --edge: light-dark(#827d6a, #707869);
        --button: light-dark(#34533e, #bbd38f);
        --button-ink: light-dark(#fffaf0, #182715);
        --focus: light-dark(#1d5d40, #d6ed9c);
      }
      section {
        font: 14px/1.45 system-ui, sans-serif;
        color: var(--ink);
        background: var(--shell);
        border-bottom: 1px solid var(--edge);
      }
      .inner { box-sizing: border-box; max-width: 1200px; margin: auto; padding: 10px clamp(12px, 3vw, 20px); }
      header { display: flex; align-items: baseline; gap: 6px 12px; flex-wrap: wrap; margin-bottom: 8px; }
      h2 { flex: 1 1 16rem; min-width: 0; font: 700 14px/1.45 var(--mono); margin: 0; overflow-wrap: anywhere; }
      .actions { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 12px; }
      button {
        font: 700 12px/1.45 var(--mono);
        color: var(--button-ink);
        background: var(--button);
        padding: 4px 8px;
        border: 1px solid var(--edge);
        border-radius: 3px;
        box-shadow: 0 2px var(--edge);
        cursor: pointer;
      }
      button:active { transform: translateY(1px); box-shadow: 0 1px var(--edge); }
      a { color: light-dark(#23513c, #c7e29b); text-underline-offset: 3px; }
      :focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
      .display {
        padding: 7px 10px;
        border: 3px solid light-dark(#4e5646, #788363);
        border-radius: 7px;
        background: #d6e5ad;
        color: #23351f;
        box-shadow: inset 0 2px #a4b77a;
      }
      ul { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0; margin: 0; }
      p { font: 600 13px/1.45 var(--mono); margin: 0; overflow-wrap: anywhere; }
      ul + p { border-top: 1px dashed #647449; margin-top: 6px; padding-top: 6px; }
    `);
    const section = element("section", "");
    section.setAttribute("aria-label", "Game Check");
    section.lang = browser.i18n.getUILanguage();
    const inner = element("div", "");
    inner.className = "inner";
    const header = element("header", "");
    const link = element("a", "GameNative");
    link.href = "https://gamenative.app/compatibility/";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const dismiss = element("button", t("close"));
    dismiss.type = "button";
    dismiss.addEventListener("click", () => {
      dismissedPages.add(pageKey);
      ++lookup;
      shown = undefined;
      removeBanner();
      browser.storage.local.set({ [globalThis.gameCheckDismissedKey(pageKey)]: true }).catch(() => {});
    });
    const heading = element("h2", game.title);
    const actions = element("div", "");
    actions.className = "actions";
    actions.append(link, dismiss);
    header.append(heading, actions);
    const body = element("div", "");
    body.className = "display";
    body.setAttribute("aria-live", "polite");
    body.append(element("p", t("checking")));
    inner.append(header, body);
    section.append(inner);
    root.adoptedStyleSheets = [css];
    root.append(section);
    document.body.prepend(next);
    host = next;
    return { body, heading };
  }

  async function update(force = false, resolved) {
    const request = ++lookup;
    const href = location.href;
    const pageKey = globalThis.gameCheckPageKey(href);
    const dismissedKey = globalThis.gameCheckDismissedKey(pageKey);
    const settings = await browser.storage.local.get([pageKey, dismissedKey]).catch(() => ({}));
    const saved = resolved ?? settings[pageKey];
    if (request !== lookup || pageKey !== globalThis.gameCheckPageKey(location.href)) return;
    if (settings[dismissedKey] || dismissedPages.has(pageKey)) {
      shown = undefined;
      host?.remove();
      return;
    }
    const game = saved ?? globalThis.inspectGamePage(true);
    if (!game?.title) {
      shown = undefined;
      host?.remove();
      return;
    }
    // Separate extension instances have isolated globals, but share the document.
    if (!ownsBanner) {
      if (document.documentElement.hasAttribute(ownerAttribute)) return;
      document.documentElement.setAttribute(ownerAttribute, "");
      ownsBanner = true;
    }
    const key = `${pageKey}\n${game.title}`;
    if (!force && key === shown && host?.isConnected) return;
    shown = key;
    const { body, heading } = mount(game, pageKey);
    const currentHost = host;
    try {
      const data = await browser.runtime.sendMessage({ type: "game-check-banner", title: game.title, steamId: game.steamId, resolved: saved });
      if (host !== currentHost || !currentHost.isConnected) return;
      if (!data || data.error) throw new Error();
      heading.textContent = `${game.title} · ${data.profile.name} · ${data.profile.gpu}`;
      const list = element("ul", "");
      for (const { label, owned } of data.libraries) {
        const status = owned === null ? t("unconfigured") : owned ? t("owned") : t("absent");
        const item = element("li", `${label}: `);
        item.append(element(owned ? "strong" : "span", status));
        list.append(item);
      }
      body.replaceChildren(list);
      renderReports(body, data.reports, data.profile);
    } catch {
      body.replaceChildren(element("p", t("bannerError")));
    }
  }

  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => { timer = undefined; update(); }, 180);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(() => {
    if (location.href === observedUrl) return;
    observedUrl = location.href;
    schedule();
  }, 750);
  browser.runtime.onMessage.addListener(message => {
    if (message?.type === "game-check-resolved" &&
        message.pageKey === globalThis.gameCheckPageKey(location.href) &&
        message.saved?.title) {
      update(true, message.saved);
    }
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const pageKey = globalThis.gameCheckPageKey(location.href);
    const dismissedKey = globalThis.gameCheckDismissedKey(pageKey);
    if (dismissedKey in changes) {
      if (!changes[dismissedKey].newValue) dismissedPages.delete(pageKey);
      update(true);
    } else if (pageKey in changes) update(true, changes[pageKey].newValue);
    else if (["steam", "gog", "soc"].some(key => key in changes)) update(true);
  });
  update();
})();
