// End-to-end test of the Offer Wallet Sync extension: a real Chromium with the extension
// loaded, a stand-in Chase page that loads offers as you scroll, and the Offer Wallet page
// inside a frame on a stand-in claude.ai tab. No real site is contacted.
// Run with: node --test tests/*.test.js
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadPlaywright, wrap, fakeClaude } = require("./harness");

const EXT = path.join(__dirname, "..", "extension");
const WALLET_ID = "TESTwallet1234567890";
const WALLET_URL = "https://claude.ai/artifact/" + WALLET_ID;
const CARDS = {
  chase: { issuer: "Chase", name: "Sapphire Preferred", last4: "4421", color: 0, createdAt: 1 },
  chase2: { issuer: "Chase", name: "Freedom Flex", last4: "7788", color: 1, createdAt: 2 },
  amex: { issuer: "Amex", name: "Gold", last4: "1009", color: 2, createdAt: 3 },
};

// 100 offers, 20 at a time, more appear only when you scroll near the bottom.
const BANK_PAGE = `<!doctype html><title>Chase Offers</title><body style="margin:0">
<nav>Accounts Pay &amp; transfer</nav>
<main><h1>Chase Offers for Sapphire Preferred (...4421)</h1><p>Account 4111111111111111</p><div id="list"></div>
<form><button type="button" id="danger" onclick="window.__dangerClicked=true">Show more</button></form></main>
<script>
  let n = 0;
  function more() { for (let i = 0; i < 20 && n < 100; i++, n++) { const d = document.createElement("div"); d.style.height = "90px"; d.innerText = "Merchant " + n + "\\n" + (5 + n % 10) + "% cash back\\n" + (3 + n % 20) + "d left"; document.getElementById("list").append(d); } }
  more();
  addEventListener("scroll", () => { if (innerHeight + scrollY > document.body.scrollHeight - 400) setTimeout(more, 150); });
</script>`;
// Same idea, but the window itself doesn't scroll: the offers sit in a scrolling panel, as on many app-style sites.
const PANEL_PAGE = `<!doctype html><title>Amex Offers</title><body style="margin:0;height:100vh;overflow:hidden">
<main><div id="panel" style="height:100vh;overflow-y:auto"><h1>Amex Offers, Gold Card ending 1009</h1><div id="list"></div></div></main>
<script>
  let n = 0; const panel = document.getElementById("panel");
  function more() { for (let i = 0; i < 20 && n < 60; i++, n++) { const d = document.createElement("div"); d.style.height = "90px"; d.innerText = "Store " + n + "\\nSpend $50 or more, get $10 back\\nExpires 12/31/2099"; document.getElementById("list").append(d); } }
  more();
  panel.addEventListener("scroll", () => { if (panel.scrollTop + panel.clientHeight > panel.scrollHeight - 400) setTimeout(more, 600); });
</script>`;
const hostPage = (frameUrl) => `<!doctype html><title>Offer Wallet</title><body style="margin:0"><iframe src="${frameUrl}" style="border:0;width:100vw;height:100vh"></iframe>`;

let ctx, extId, dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ow-ext-"));
  ctx = await loadPlaywright().chromium.launchPersistentContext(dir, {
    channel: "chromium", headless: true, viewport: { width: 900, height: 800 },
    args: ["--disable-extensions-except=" + EXT, "--load-extension=" + EXT],
  });
  ctx.setDefaultTimeout(8000);
  await ctx.addInitScript(fakeClaude, { seed: { cards: CARDS } });
  await ctx.addInitScript(() => { window.__sampleReply = [{ m: "Merchant 7", k: "percent", v: 12, exp: "2099-01-01", a: false }]; });
  await ctx.route("https://www.chase.com/**", (r) => r.fulfill({ contentType: "text/html", body: BANK_PAGE }));
  await ctx.route("https://www.americanexpress.com/**", (r) => r.fulfill({ contentType: "text/html", body: PANEL_PAGE }));
  await ctx.route("https://evil.example/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>Not a bank</title>hello" }));
  await ctx.route("https://frame.offer-wallet.test/**", (r) => r.fulfill({ contentType: "text/html", body: wrap() }));
  await ctx.route("https://claude.ai/**", (r) => r.fulfill({ contentType: "text/html", body: hostPage("https://frame.offer-wallet.test/") }));
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
  extId = new URL(sw.url()).host;
});
after(async () => { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); });

async function popup() {
  const p = await ctx.newPage();
  await p.goto("chrome-extension://" + extId + "/popup.html");
  await p.evaluate((u) => chrome.storage.local.set({ walletUrl: u }), WALLET_URL);
  await p.reload();
  return p;
}
const statusText = (p) => p.locator("#status").innerText();

test("extension: one click scrolls the bank page and the offers land in Offer Wallet", async () => {
  const bank = await ctx.newPage();
  await bank.goto("https://www.chase.com/offers");
  const wallet = await ctx.newPage();
  await wallet.goto(WALLET_URL);
  const frame = wallet.frameLocator("iframe");
  await frame.locator("#shop-q").waitFor();
  const pop = await popup();

  assert.match(await pop.locator("#tabs li").first().innerText(), /Chase\s+Chase Offers/);
  await pop.click("#tabs button");
  await frame.locator("#imp-out .panel").waitFor({ timeout: 60000 });

  // The whole lazily loaded list was captured, with the account number masked.
  const app = wallet.frames().find((f) => f.url().includes("frame.offer-wallet.test"));
  const sent = await app.evaluate(() => window.__sampleCalls.map((c) => c.prompt).join("\n"));
  assert.match(sent, /Merchant 0\n/);
  assert.match(sent, /Merchant 99\n/);
  assert.doesNotMatch(sent, /4111111111111111/);

  // The card was recognised from the "...4421" on the page, even with two Chase cards saved.
  assert.equal(await frame.locator("#imp-card").inputValue(), "chase");
  assert.match(await frame.locator("#imp-out h2").innerText(), /Found 1 offer for Chase Sapphire Preferred ••4421/);
  assert.match(await frame.locator("#imp-note").innerText(), /Got your Chase offers page from the browser extension/);
  assert.equal(await app.evaluate(() => Object.keys(window.__store.offers).length), 0, "nothing is saved before review");

  await frame.locator('[data-act="imp-save"]').click();
  await app.waitForFunction(() => Object.keys(window.__store.offers).length === 1);
  const [saved] = Object.values(await app.evaluate(() => window.__store.offers));
  assert.deepEqual([saved.cardId, saved.merchant, saved.kind, saved.v], ["chase", "Merchant 7", "percent", 12]);

  // The bank page was only scrolled: the button inside a form was not pressed, and it is back at the top.
  assert.equal(await bank.evaluate(() => window.__dangerClicked), undefined);
  assert.equal(await bank.evaluate(() => scrollY), 0);
  // The capture was acknowledged and removed from the extension's memory.
  await pop.waitForFunction(() => /Offer Wallet has the page/.test(document.querySelector("#status").textContent));
  // The capture summary (how much was read and why it stopped) survives the hand-off confirmation.
  assert.match(await statusText(pop), /Read [\d,]+ lines from Chase in \d+s \(reached the end\)\. Offer Wallet has the page/);
  assert.deepEqual(await pop.evaluate(async () => (await chrome.storage.session.get("queue")).queue), []);
  await Promise.all([bank.close(), wallet.close(), pop.close()]);
});

test("extension: a capture waits until Offer Wallet is opened, and other claude.ai pages never get it", async () => {
  const bank = await ctx.newPage();
  await bank.goto("https://www.chase.com/offers");
  const other = await ctx.newPage(); // a different artifact that claims to be Offer Wallet
  await other.goto("https://claude.ai/artifact/SOMEONEelse12345678");
  await other.frameLocator("iframe").locator("#shop-q").waitFor();
  const pop = await popup();
  await pop.click("#tabs button");
  await pop.waitForFunction(() => /Open Offer Wallet to finish/.test(document.querySelector("#status").textContent), null, { timeout: 60000 });

  const otherApp = other.frames().find((f) => f.url().includes("frame.offer-wallet.test"));
  await other.bringToFront(); // makes that page announce itself again
  await otherApp.evaluate(() => window.top.postMessage({ offerWallet: "ready" }, "*"));
  await other.waitForTimeout(500);
  assert.equal(await otherApp.evaluate(() => window.__sampleCalls.length), 0);
  assert.equal(await other.frameLocator("iframe").locator("#imp-note").isHidden(), true);

  const wallet = await ctx.newPage();
  await wallet.goto(WALLET_URL);
  await wallet.frameLocator("iframe").locator("#imp-out .panel").waitFor({ timeout: 20000 });
  await Promise.all([bank.close(), other.close(), wallet.close(), pop.close()]);
});

test("extension: only Chase and Amex tabs are offered, and others are refused", async () => {
  const notBank = await ctx.newPage();
  await notBank.goto("https://evil.example/chase.com/offers");
  const pop = await popup();
  assert.equal(await pop.locator("#tabs li").count(), 0);
  assert.equal(await pop.locator("#none").isVisible(), true);
  const tabId = await pop.evaluate(async () => (await chrome.tabs.query({})).find((t) => !t.url).id /* the extension can't even see this tab's address */);
  await pop.evaluate((id) => chrome.runtime.sendMessage({ type: "sync", tabId: id }), tabId);
  await pop.waitForFunction(() => /isn't a Chase or Amex page/.test(document.querySelector("#status").textContent));
  await Promise.all([notBank.close(), pop.close()]);
});

test("extension: offers inside a scrolling panel that loads slowly are all captured", async () => {
  const bank = await ctx.newPage();
  await bank.goto("https://www.americanexpress.com/offers");
  const wallet = await ctx.newPage();
  await wallet.goto(WALLET_URL);
  const frame = wallet.frameLocator("iframe");
  await frame.locator("#shop-q").waitFor();
  const pop = await popup();
  await pop.waitForFunction(() => /connected/.test(document.querySelector("#conn").textContent));
  await pop.click("#tabs button");
  await frame.locator("#imp-out .panel").waitFor({ timeout: 60000 });
  const app = wallet.frames().find((f) => f.url().includes("frame.offer-wallet.test"));
  const sent = await app.evaluate(() => window.__sampleCalls.map((c) => c.prompt).join("\n"));
  assert.match(sent, /Store 0\n/);
  assert.match(sent, /Store 59\n/);
  assert.equal(await frame.locator("#imp-card").inputValue(), "amex");
  assert.match(await statusText(pop), /Offer Wallet has the page|Sent to Offer Wallet/);
  await Promise.all([bank.close(), wallet.close(), pop.close()]);
});
