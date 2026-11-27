const DEFAULT_WALLET_URL = "https://claude.ai/artifact/Y6wRFm6Kqj12cUFhY3PcXt";
const BANK_URLS = ["https://*.chase.com/*", "https://*.americanexpress.com/*"];
const $ = (id) => document.getElementById(id);
const walletIdFrom = (url) => { try { const u = new URL(url); const seg = u.pathname.split("/").filter(Boolean).pop(); return u.hostname === "claude.ai" && /^[A-Za-z0-9-]{8,}$/.test(seg || "") ? seg : null; } catch (e) { return null; } };
let busy = false;

function showStatus(s) {
  const el = $("status");
  if (!s || Date.now() - s.at > 10 * 60 * 1000) { el.hidden = true; return; }
  el.hidden = false; el.className = s.state; el.textContent = s.text;
  busy = s.state === "working" && Date.now() - s.at < 90 * 1000;
  document.querySelectorAll("#tabs button").forEach((b) => (b.disabled = busy));
}

async function listTabs() {
  const tabs = await chrome.tabs.query({ url: BANK_URLS });
  tabs.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
  const ul = $("tabs");
  ul.textContent = "";
  for (const tab of tabs) {
    const li = document.createElement("li"), div = document.createElement("div"), b = document.createElement("b"), span = document.createElement("span"), btn = document.createElement("button");
    b.textContent = /americanexpress\.com$/.test(new URL(tab.url).hostname) ? "Amex" : "Chase";
    span.textContent = tab.title || tab.url;
    btn.textContent = "Sync offers"; btn.className = "primary"; btn.disabled = busy; btn.dataset.tabId = tab.id;
    btn.addEventListener("click", () => {
      showStatus({ state: "working", text: "Starting…", at: Date.now() });
      chrome.runtime.sendMessage({ type: "sync", tabId: tab.id });
    });
    div.append(b, span); li.append(div, btn); ul.append(li);
  }
  $("none").hidden = tabs.length > 0;
}

async function walletUrl() { const { walletUrl: u } = await chrome.storage.local.get("walletUrl"); return walletIdFrom(u) ? u : DEFAULT_WALLET_URL; }

$("open").addEventListener("click", async () => {
  const url = await walletUrl(), id = walletIdFrom(url);
  const open = (await chrome.tabs.query({ url: "https://claude.ai/*" })).find((t) => (t.url || "").includes(id));
  if (open) { await chrome.tabs.update(open.id, { active: true }); await chrome.windows.update(open.windowId, { focused: true }); }
  else await chrome.tabs.create({ url });
});
$("wallet").addEventListener("change", async (ev) => {
  const v = ev.target.value.trim();
  if (!v) { await chrome.storage.local.remove("walletUrl"); $("wallet-msg").textContent = "Using the default link."; return; }
  if (!walletIdFrom(v)) { $("wallet-msg").textContent = "That doesn't look like a claude.ai artifact link."; return; }
  await chrome.storage.local.set({ walletUrl: v }); $("wallet-msg").textContent = "Saved.";
});

// Fallback when the page can't be handed over automatically: copy it, then paste into Import.
$("copy").addEventListener("click", async () => {
  const queue = (await chrome.storage.session.get("queue")).queue || [];
  if (!queue.length) return;
  try { await navigator.clipboard.writeText(queue[queue.length - 1].text); $("copy").textContent = "Copied. Paste into Import"; }
  catch (e) { $("copy").textContent = "Couldn't copy"; }
});
async function showQueue() { $("copy").hidden = !((await chrome.storage.session.get("queue")).queue || []).length; }
async function showConnection() {
  let w = null;
  try { w = await chrome.runtime.sendMessage({ type: "walletState" }); } catch (e) {}
  $("conn").textContent = !w ? "" : w.connected ? "Offer Wallet tab: connected." : w.tabs ? "Offer Wallet tab: open, but not answering. Click on it or reload it." : "Offer Wallet tab: not open.";
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "session") return;
  if (changes.status) showStatus(changes.status.newValue);
  if (changes.queue) showQueue();
});
(async () => {
  $("wallet").value = await walletUrl();
  showStatus((await chrome.storage.session.get("status")).status);
  await listTabs(); await showQueue(); await showConnection();
})();
