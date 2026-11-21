(() => {
  const t = (key, ...args) => browser.i18n.getMessage(key, args.map(String));
  const ownerAttribute = "data-game-check-banner-owner";
  let ownsBanner = false;
  let host;
  let shown;
  let closed;
  let timer;
  let observedUrl = location.href;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function renderReports(section, reports, profile) {
    if (reports.state !== "ok" || !reports.runs.length) {
      section.append(element("p", {
        unknown: t("bannerUnknown"),
        error: t("bannerNetwork")
      }[reports.state] ?? t("noReports", profile.gpu)));
      return;
    }
    const { runs, total } = reports;
    const odin = run => /odin\s*3/i.test(run.model);
    function range(reports) {
      const fps = reports.map(run => run.fps).filter(fps => Number.isFinite(fps) && fps > 0).sort((a, b) => a - b);
      if (!fps.length) return "";
      const min = Math.round(fps[0]);
      const max = Math.round(fps.at(-1));
      return min === max ? `${min} FPS` : `${min}–${max} FPS`;
    }
    const overall = range(runs);
    const odinRange = range(runs.filter(odin));
    const count = total > runs.length ? t("countOf", runs.length, total) : runs.length;
    section.append(element("p", [
      count === 1 ? t("reportOne") : t("reportCount", count), overall ? t("fpsRange", overall.replace(/ FPS$/, "")) : t("missingFps"), odinRange && `Odin 3: ${odinRange}`
    ].filter(Boolean).join(" · ")));

    const details = element("details", "");
    details.append(element("summary", t("devices")));
    for (const run of [...runs].sort((a, b) => Number(odin(b)) - Number(odin(a)) || (b.fps > 0) - (a.fps > 0))) {
      const row = element("div", "");
      row.className = "report";
      const metadata = [run.store, run.version && `App ${run.version}`, run.rating != null && `${run.rating}/5`, run.resolution].filter(Boolean);
      row.append(
        element("strong", run.model || t("unknownDevice")),
        element("span", run.fps > 0 ? `${Math.round(run.fps)} FPS` : t("missingFps")),
        element("small", metadata.join(" · "))
      );
      if (run.notes) row.append(element("small", run.notes));
      details.append(row);
    }
    section.append(details);
  }

  function mount(game) {
    host?.remove();
    const next = element("div", "");
    next.style.setProperty("all", "initial", "important");
    next.style.setProperty("display", "block", "important");
    const root = next.attachShadow({ mode: "closed" });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host { color-scheme: light dark; }
      section { font: 14px/1.5 system-ui, sans-serif; color: light-dark(#152630, #edf5fa); background: light-dark(#f0f8f8, #14252d); border-bottom: 1px solid light-dark(#b7cbcd, #3e5863); }
      .inner { box-sizing: border-box; max-width: 1200px; margin: auto; padding: 12px 20px; }
      header { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
      h2 { font-size: 15px; margin: 0; overflow-wrap: anywhere; }
      header a { margin-left: auto; }
      button { font: inherit; color: inherit; background: transparent; padding: 2px 7px; border: 1px solid currentColor; border-radius: 4px; cursor: pointer; }
      a { color: light-dark(#075c63, #71ded9); }
      ul { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0; margin: 6px 0; }
      p { margin: 4px 0; }
      summary { cursor: pointer; font-weight: 650; }
      .report { padding: 6px 0; border-top: 1px solid light-dark(#b7cbcd, #3e5863); overflow-wrap: anywhere; }
      .report span { margin-inline-start: 10px; }
      small { display: block; font-size: 12px; }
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
    dismiss.addEventListener("click", () => { closed = shown; next.remove(); });
    const heading = element("h2", game.title);
    header.append(heading, link, dismiss);
    const body = element("div", "");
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

  async function update(force = false) {
    const game = globalThis.inspectGamePage(true);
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
    const key = `${location.origin}${location.pathname}\n${game.title}`;
    if (key === closed || (!force && key === shown && host?.isConnected)) return;
    shown = key;
    const { body, heading } = mount(game);
    const currentHost = host;
    try {
      const data = await browser.runtime.sendMessage({ type: "game-check-banner", ...game });
      if (host !== currentHost || !currentHost.isConnected) return;
      if (!data || data.error) throw new Error();
      heading.textContent = `${game.title} · ${data.profile.name} · ${data.profile.gpu}`;
      const list = element("ul", "");
      for (const { label, owned } of data.libraries) {
        const status = owned === null ? t("unconfigured") : owned ? t("owned") : t("absent");
        list.append(element("li", `${label}: ${status}`));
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
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ["steam", "gog", "epic", "soc"].some(key => key in changes)) update(true);
  });
  update();
})();
