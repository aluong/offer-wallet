// Runs on claude.ai tabs (top frame only). It hands captured offer pages to the Offer Wallet
// page, which lives in a frame inside the tab. The background worker only releases captures
// to the tab whose address is your Offer Wallet link, so other claude.ai pages get nothing.
(() => {
  if (window.top !== window || window.__offerWalletBridge) return;
  window.__offerWalletBridge = true;
  let wallet = null; // the frame that announced itself as Offer Wallet

  // Only accept a frame inside this tab: never an opener or another window.
  function isInsideThisTab(w) {
    try { for (let i = 0; i < 6 && w; i++) { if (w === window) return i > 0; if (w.parent === w) return false; w = w.parent; } } catch (e) {}
    return false;
  }
  async function deliver() {
    if (!wallet) return;
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: "take" }); } catch (e) { return; }
    for (const item of (res && res.items) || []) {
      try { wallet.postMessage({ offerWallet: "capture", id: item.id, issuer: item.issuer, text: item.text, title: item.title, capturedAt: item.capturedAt }, "*"); } catch (e) {}
    }
  }
  // Ask any frame in this tab to announce itself, in case it loaded before this script did. Carries no data.
  function ping(w, depth) {
    for (let i = 0; i < w.frames.length && i < 20; i++) {
      try { w.frames[i].postMessage({ offerWallet: "ping" }, "*"); if (depth < 3) ping(w.frames[i], depth + 1); } catch (e) {}
    }
  }
  window.addEventListener("message", (ev) => {
    const d = ev.data;
    if (!d || typeof d !== "object") return;
    if (d.offerWallet === "ready" && isInsideThisTab(ev.source)) { wallet = ev.source; deliver(); }
    else if (d.offerWallet === "ack" && wallet && ev.source === wallet && typeof d.id === "string") {
      try { chrome.runtime.sendMessage({ type: "ack", id: d.id.slice(0, 64) }); } catch (e) {}
    }
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || (msg.type !== "pending" && msg.type !== "state")) return;
    if (wallet && msg.type === "pending") deliver();
    if (wallet) { reply({ wallet: true }); return; }
    // Not heard from the page yet: ask, then answer once it has had a moment to reply.
    ping(window, 0);
    setTimeout(() => reply({ wallet: !!wallet }), 600);
    return true;
  });
  ping(window, 0);
})();
