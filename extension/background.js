// Offer Wallet Sync: service worker.
// Flow: popup asks to sync a bank tab -> capture.js runs there and reports the page text ->
// the text waits in session storage (memory only) -> bridge.js on the Offer Wallet tab collects it.
const DEFAULT_WALLET_URL = "https://claude.ai/artifact/Y6wRFm6Kqj12cUFhY3PcXt";
const BANKS = [
  { issuer: "Chase", host: /(^|\.)chase\.com$/ },
  { issuer: "Amex", host: /(^|\.)americanexpress\.com$/ },
];

const issuerFor = (url) => { try { const u = new URL(url); return u.protocol === "https:" ? (BANKS.find((b) => b.host.test(u.hostname)) || {}).issuer || null : null; } catch (e) { return null; } };
const walletIdFrom = (url) => { try { const u = new URL(url); const seg = u.pathname.split("/").filter(Boolean).pop(); return u.hostname === "claude.ai" && /^[A-Za-z0-9-]{8,}$/.test(seg || "") ? seg : null; } catch (e) { return null; } };
async function walletUrl() { const { walletUrl: u } = await chrome.storage.local.get("walletUrl"); return walletIdFrom(u) ? u : DEFAULT_WALLET_URL; }
async function isWalletTab(url) { try { return new URL(url).hostname === "claude.ai" && url.includes(walletIdFrom(await walletUrl())); } catch (e) { return false; } }
const setStatus = (state, text) => chrome.storage.session.set({ status: { state, text, at: Date.now() } });
const getQueue = async () => (await chrome.storage.session.get("queue")).queue || [];

// Talk to the bridge on each open Offer Wallet tab. If the tab was open before the extension
// was installed it has no bridge yet, so add one.
async function askWallets(type) {
  const out = { tabs: 0, connected: 0 };
  for (const tab of await chrome.tabs.query({ url: "https://claude.ai/*" })) {
    if (!(await isWalletTab(tab.url || ""))) continue;
    out.tabs++;
    let res = null;
    try { res = await chrome.tabs.sendMessage(tab.id, { type }, { frameId: 0 }); }
    catch (e) {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["bridge.js"] });
        await new Promise((r) => setTimeout(r, 400));
        res = await chrome.tabs.sendMessage(tab.id, { type }, { frameId: 0 });
      } catch (e2) {}
    }
    if (res && res.wallet) out.connected++;
  }
  return out;
}

async function sync(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const issuer = issuerFor(tab.url || "");
  if (!issuer) return setStatus("error", "That tab isn't a Chase or Amex page.");
  await setStatus("working", "Scrolling through your " + issuer + " offers. Keep that tab open…");
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ["capture.js"] }); }
  catch (e) { await setStatus("error", "Couldn't read that tab. Reload the page and try again."); }
}

async function captured(msg, tab) {
  const issuer = issuerFor(tab.url || "");
  if (!issuer) return;
  if (msg.error || typeof msg.text !== "string" || msg.text.trim().length < 40) return setStatus("error", msg.error || "No text found on that page. Open the offers list first.");
  const text = msg.text.slice(0, 200000);
  const item = { id: crypto.randomUUID(), issuer, text, title: String(msg.title || "").slice(0, 120), capturedAt: Date.now() };
  const queue = (await getQueue()).slice(-4); // keep at most five pages waiting
  queue.push(item);
  await chrome.storage.session.set({ queue });
  const what = "Read " + text.split("\n").length.toLocaleString() + " lines from " + issuer + " in " + (msg.seconds || 0) + "s (" + String(msg.why || "done").slice(0, 60) + "). ";
  await chrome.storage.session.set({ lastRead: what });
  const w = await askWallets("pending");
  // The wallet may already have collected it while we were asking; don't overwrite its confirmation.
  if (!(await getQueue()).some((q) => q.id === item.id)) return;
  await setStatus("waiting", what + (w.connected ? "Sent to Offer Wallet: switch to that tab to review and save."
    : w.tabs ? "Offer Wallet is open but didn't answer. Click on that tab, or reload it. You can also use Copy below and paste into Import."
    : "Now press Open Offer Wallet to finish."));
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    if (!msg || typeof msg.type !== "string" || sender.id !== chrome.runtime.id) return reply(null);
    const fromPopup = typeof sender.url === "string" && sender.url.startsWith(chrome.runtime.getURL("popup.html"));
    const fromWallet = !!sender.tab && sender.frameId === 0 && await isWalletTab(sender.tab.url || "");
    const fromBank = !!sender.tab && sender.frameId === 0 && !!issuerFor(sender.tab.url || "");
    if (msg.type === "sync" && fromPopup && Number.isInteger(msg.tabId)) { await sync(msg.tabId); return reply({ ok: true }); }
    if (msg.type === "walletState" && fromPopup) return reply(await askWallets("state"));
    if (msg.type === "progress" && fromBank) { await setStatus("working", msg.note ? String(msg.note).slice(0, 80) : "Scrolling… " + (Number(msg.lines) || 0).toLocaleString() + " lines read so far. Keep that tab open."); return reply(null); }
    if (msg.type === "captured" && fromBank) { await captured(msg, sender.tab); return reply(null); }
    if (msg.type === "take" && fromWallet) return reply({ items: await getQueue() });
    if (msg.type === "ack" && fromWallet && typeof msg.id === "string") {
      const queue = (await getQueue()).filter((q) => q.id !== msg.id);
      await chrome.storage.session.set({ queue });
      if (!queue.length) await setStatus("ok", ((await chrome.storage.session.get("lastRead")).lastRead || "") + "Offer Wallet has the page. Review and save the offers there.");
      return reply({ ok: true });
    }
    reply(null);
  })();
  return true; // reply asynchronously
});
