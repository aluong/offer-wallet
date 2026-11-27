// Test harness: loads offer-wallet.html the way the Artifact viewer does and
// stands in for the platform's `window.claude` (db + sample capabilities).
const fs = require("node:fs");
const path = require("node:path");

function loadPlaywright() {
  try { return require("playwright"); } catch (e) { return require("/opt/node-tools/node_modules/playwright"); }
}

const PAGE = path.join(__dirname, "..", "offer-wallet.html");

// The publish-time skeleton: the page file is body content only.
function wrap() {
  return '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">' +
    "<style>[hidden]{display:none!important}body{margin:0;font:14px system-ui}img{max-width:100%}</style></head><body>" +
    fs.readFileSync(PAGE, "utf8") + "</body></html>";
}

// Runs inside the page before its own script. `cfg`:
//   seed:    {cards: {id: doc}, offers: {id: doc}}
//   noClaude: true to leave window.claude undefined (in-memory mode)
//   noSample: true to make use("sample") resolve null
function fakeClaude(cfg) {
  if (cfg.noClaude) return;
  const store = { cards: { ...(cfg.seed?.cards || {}) }, offers: { ...(cfg.seed?.offers || {}) } };
  const subs = { cards: [], offers: [] };
  let n = 0;
  const emit = (c) => subs[c].forEach((fn) => fn({
    docs: Object.entries(store[c]).map(([id, d]) => ({ id, data: () => JSON.parse(JSON.stringify(d)) })),
    metadata: { fromCache: false },
  }));
  const db = {
    collection(c) {
      const q = {
        limit() { return q; },
        onSnapshot(next) { subs[c].push(next); setTimeout(() => emit(c), 0); return () => {}; },
        async add(d) { if (window.__failWrites) throw { code: "unavailable" }; const id = "d" + (++n); store[c][id] = d; emit(c); return { id }; },
        doc(id) {
          return {
            async update(p) { if (window.__failWrites) throw { code: "unavailable" }; if (!store[c][id]) throw { code: "invalid_argument" }; Object.assign(store[c][id], p); emit(c); },
            async delete() { if (window.__failWrites) throw { code: "unavailable" }; delete store[c][id]; emit(c); },
          };
        },
      };
      return q;
    },
  };
  // Tests set window.__sampleReply to a value, an Error-like {code}, or a function(prompt, opts).
  window.__sampleCalls = [];
  const sample = async () => ({ text: "", truncated: false });
  sample.json = async (prompt, opts) => {
    window.__sampleCalls.push({ prompt, images: opts && opts.images ? opts.images.length : 0 });
    const r = typeof window.__sampleReply === "function" ? window.__sampleReply(prompt, opts) : window.__sampleReply;
    if (r && r.code) throw r;
    return r;
  };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 4, maxInputBytes: 2e7, mediaTypes: ["image/png"] } });
  window.__store = store;
  window.claude = { use: async (name) => (name === "db" ? db : name === "sample" && !cfg.noSample ? sample : null) };
}

async function open(browser, cfg = {}, viewport = { width: 390, height: 844 }) {
  const page = await browser.newPage({ viewport, colorScheme: cfg.colorScheme || "light" });
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript(fakeClaude, cfg);
  // Served from a fake origin so the init script runs before the page's own script.
  await page.route("http://offer-wallet.test/**", (r) => r.fulfill({ contentType: "text/html", body: wrap() }));
  await page.goto("http://offer-wallet.test/");
  await page.waitForTimeout(50);
  return page;
}

// Local-date helper matching the page's own todayStr()/daysLeft().
function dayOffset(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

module.exports = { loadPlaywright, open, wrap, dayOffset, fakeClaude };
