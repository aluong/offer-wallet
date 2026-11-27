// Injected into a Chase or Amex tab only when you press Sync in the popup.
// It scrolls the page so every offer loads, reads the visible text, and reports it to the
// extension's background worker. It never reads cookies, storage, forms or network traffic,
// and never submits anything.
(() => {
  const send = (msg) => { try { chrome.runtime.sendMessage(msg).catch(() => {}); } catch (e) {} };
  if (window.__offerWalletCapturing) { send({ type: "progress", note: "Still scrolling this tab…" }); return; }
  window.__offerWalletCapturing = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const MAX_CHARS = 200000, MAX_MS = 150000;

  const root = () => document.querySelector("main, [role=main]") || document.body;
  const read = () => (root().innerText || "").replace(/\n{3,}/g, "\n\n");
  const canScroll = (el) => el.scrollHeight > el.clientHeight + 40 && /(auto|scroll|overlay)/.test(getComputedStyle(el).overflowY);
  // What actually scrolls: the window, plus any scrolling panel that contains the middle of the screen.
  function scrollers() {
    const list = [document.scrollingElement || document.documentElement];
    for (const x of [0.5, 0.25, 0.75]) {
      let el = document.elementFromPoint(innerWidth * x, innerHeight * 0.6);
      for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) if (canScroll(el) && !list.includes(el)) list.push(el);
    }
    return list;
  }
  // Only plain "show more" style buttons are pressed: never links, never anything inside a form.
  const MORE = /^(show|load|view|see) (more|all)( offers)?$/i;
  function pressMore() {
    let pressed = 0;
    for (const b of document.querySelectorAll("button, [role=button]")) {
      if (pressed >= 3) break;
      if (b.closest("form") || b.closest("a[href]") || b.disabled) continue;
      if (MORE.test((b.innerText || "").trim()) && b.offsetParent !== null) { b.click(); pressed++; }
    }
    return pressed;
  }
  const probe = (text) => { const lines = text.split("\n").filter((l) => l.trim().length > 8); return lines.length ? [lines[0], lines[lines.length >> 1], lines[lines.length - 1]] : []; };

  (async () => {
    const t0 = Date.now(), snaps = [read()];
    const first = scrollers(), start = first.map((el) => el.scrollTop);
    let still = 0, steps = 0, why = "reached the end";
    try {
      while (still < 6) {
        if (Date.now() - t0 > MAX_MS) { why = "stopped after " + Math.round(MAX_MS / 1000) + " seconds"; break; }
        if (snaps.join("\n").length > MAX_CHARS) { why = "page is very long, stopped early"; break; }
        let moved = false;
        for (const el of scrollers()) {
          const before = el.scrollTop;
          el.scrollTo({ top: before + Math.max(300, el.clientHeight * 0.85), behavior: "instant" });
          if (el.scrollTop > before + 2) moved = true;
        }
        const pressed = pressMore();
        steps++;
        // At the bottom, wait longer: more offers often load a moment after you arrive.
        await sleep(moved || pressed ? 300 : 800);
        const now = read(), last = snaps[snaps.length - 1];
        // If earlier lines vanished, the list recycles rows as it scrolls: keep both pieces.
        if (probe(last).every((l) => now.includes(l))) snaps[snaps.length - 1] = now; else snaps.push(now);
        still = !moved && !pressed && now === last ? still + 1 : 0;
        if (steps % 4 === 0) send({ type: "progress", lines: snaps.join("\n").split("\n").length });
      }
      first.forEach((el, i) => el.scrollTo({ top: start[i], behavior: "instant" }));
      const text = snaps.join("\n").replace(/\d{6,}/g, "#").slice(0, MAX_CHARS); // mask account-style numbers before the text leaves the tab
      send({ type: "captured", text, title: document.title.slice(0, 120), steps, why, seconds: Math.round((Date.now() - t0) / 1000) });
    } catch (e) {
      send({ type: "captured", error: "This page couldn't be read (" + String((e && e.message) || e).slice(0, 80) + ")." });
    } finally {
      window.__offerWalletCapturing = false;
    }
  })();
})();
