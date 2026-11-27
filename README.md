# Offer Wallet

One place for the merchant offers on all your Chase and Amex cards, built to answer one question at the register: **which card do I pay with here?**

Live page: https://claude.ai/artifact/Y6wRFm6Kqj12cUFhY3PcXt (private to you until you share it from the page's Share menu).

## What it does

| Tab | Use it for |
| --- | --- |
| **Shop** | Type a store and, optionally, what you're about to spend. Offers from every card are ranked by what they pay back, each row starting with "Pay with *card*". It warns when an offer still has to be added to the card, and when you're short of a minimum spend. With nothing typed it lists what expires in the next two weeks. |
| **Offers** | Everything you have, split into Active, To add (offers you haven't activated in the bank app yet), Used and Expired. Filter by card or store, sort by expiry, name or value, edit, delete, or bulk-clear used and expired offers. |
| **Cards** | Your cards, how many active offers each has, and when each was last imported (shown in amber after a week). "Update offers" jumps to Import for that card. |
| **Import** | Gets offers in without typing them. See below. |

Data syncs between your phone and computer through the page's own database, so you can import at a desk and look things up in a checkout line.

## Importing offers

Neither Chase nor Amex has a public API for offers, and a web page can't log in to your bank. So the import works from what you can already see. The quickest way is the Chrome extension in `extension/` (next section). Without it:

1. **Computer:** open the offers page for one card on chase.com or americanexpress.com, scroll to the bottom so every offer loads, select all (Ctrl/Cmd+A), copy, and paste into Import. For Amex, paste the Available tab and the Added to Card tab one after the other.
2. **Phone:** screenshot the offers list in the bank app and attach the screenshots. This works for a handful of offers; long lists are quicker from a computer.
3. Press **Find offers**. Claude reads the text or screenshots and lists the offers it found. Nothing is saved until you review the list and press **Save**.

Details worth knowing:

- Re-importing a card updates the offers it already has instead of duplicating them. An offer you marked used is never touched; if the bank issues it again it comes in as a new one.
- Tick **"This is the card's complete offer list"** to also remove offers that are no longer on the page. The page shows exactly which offers would be removed before you save. The option is switched off if any part of the page couldn't be read.
- Offers that have already expired start unticked.
- The first import asks your permission to use Claude, and it uses your own Claude usage.

## Offer Wallet Sync (Chrome extension)

The extension removes the copy, paste and scrolling. You open a card's offers page, click the extension icon, and press **Sync offers**. It scrolls the page until every offer has loaded, reads the text, and hands it to your Offer Wallet tab, which opens the review list for the right card.

### Install

1. Get the `extension/` folder onto your computer: clone this repository, or use GitHub's **Code > Download ZIP** and unzip it.
2. In Chrome open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked**, and choose the `extension` folder.
3. Pin "Offer Wallet Sync" to the toolbar.
4. Open your Offer Wallet link in its own tab. If it was already open, reload it once.

### Use

1. Sign in to chase.com or americanexpress.com and open the offers page for one card.
2. Click the extension icon and press **Sync offers** next to that tab. Leave the tab open while it scrolls (a few seconds to a minute).
3. Switch to Offer Wallet. The offers are listed for review; press **Save**.
4. Repeat for the next card. For Amex, sync the Available view and the Added to Card view separately.

The card is picked automatically when its last four digits appear on the page, or when it is your only card from that bank. Otherwise Offer Wallet asks you to choose.

### What the extension can and cannot touch

- It runs on a bank page **only when you press Sync**. There is no script sitting on chase.com or americanexpress.com the rest of the time.
- On the bank page it scrolls, presses plain "Show more" style buttons (never links, never anything in a form), and reads the visible text of the main content area. It does not read cookies, passwords, storage or network traffic, and it cannot move money or change anything.
- Numbers of six or more digits are masked before the text leaves the bank tab.
- The captured text is held in the browser's memory (cleared when Chrome closes) until Offer Wallet collects it, and is handed only to the claude.ai tab whose address is your Offer Wallet link. Other claude.ai pages get nothing.
- Site access: `chase.com`, `americanexpress.com` and `claude.ai`. Nothing else.
- If you republish Offer Wallet under a different link, put the new link in the extension's Settings.

### If it doesn't work

- The popup shows whether the Offer Wallet tab is **connected**, and after each sync says how many lines it read and why it stopped. Start there.
- **Nothing arrives in Offer Wallet:** make sure it is open as its own tab (the address should be your artifact link), not beside a chat, then click on that tab or reload it. If it still doesn't arrive, press **Copy captured page** in the popup and paste into Import; the extension has still done the scrolling.
- **Few or no offers found:** the bank may have changed its page. Scroll to the offers list yourself, sync again, or fall back to paste.
- The extension has been tested end to end against a stand-in bank page and a stand-in claude.ai tab, **not against a live Chase or Amex account or the live claude.ai page**. Treat the first real sync as the real test.

### Privacy

The text you paste is sent to Claude to extract the offers. Before it is sent, any run of six or more digits is replaced with `#`. Only the extracted offers (store, reward, minimum, cap, expiry, added or not) are saved. The app stores a card's name and last four digits, never a full card number. Still, a copied bank page can include your name and balances, so copy the offers page rather than your account overview.

## How offers are ranked

- With a spend amount: by the dollars you'd get back. Percent offers are capped at their maximum, fixed-dollar offers need their minimum spend, and points are valued at 1¢ each (an estimate, labelled as such).
- Without an amount: by rough percent back (a "$25 back on $150" offer counts as about 17%).
- "Best pick" appears only when one offer clearly beats the others.

Store matching ignores case, punctuation and accents, and matches from the start of words: "lulu" finds Lululemon, "depot" finds The Home Depot, "amazon fresh" finds an Amazon offer, but "gap" does not find Singapore Airlines.

## Limits

- **Import is one click per card, not a background sync.** The extension works on a bank page you have open and signed in to. It does not log in for you or run on a schedule.
- **Import accuracy depends on Claude reading the page correctly.** The review step exists for that reason. The import has been tested against simulated pages, not against a live Chase or Amex account, so check the first import of each card carefully.
- **It does not add offers to your card.** Activate them in the bank's app, then tap "I added it".
- Sharing the page with someone as a contributor lets them see and change every card and offer on it.

## Files

```
offer-wallet.html          the whole app (HTML, CSS and JavaScript in one file)
tests/harness.js           loads the page as the viewer does, with a stand-in for the platform
tests/offer-wallet.test.js 37 browser tests of the app
tests/extension.test.js    4 end-to-end tests with the extension loaded in Chromium
extension/                 Offer Wallet Sync (manifest, background worker, capture script, bridge, popup)
package.json               test and zip scripts; Playwright is the only dependency (tests only)
.github/workflows/test.yml runs the tests on every push and pull request
README.md                  this file
```

### Data model

Two collections in the artifact's database:

- `cards/{id}`: `issuer`, `name`, `last4`, `color` (0 to 5), `createdAt`, `importedAt`
- `offers/{id}`: `cardId`, `merchant`, `kind` (`percent`, `cash`, `points` or `ppd` for points per dollar), `v` (the reward amount), `min` (minimum spend), `max` (cap), `exp` (`YYYY-MM-DD` or null), `added`, `used`, `createdAt`

Example records carry `sample: true`; the "Remove examples" button deletes them.

Every document is validated when it is read (`normOffer`, `normCard`), and all text is escaped before it reaches the page, so a malformed or hostile record is skipped rather than breaking the app.

### Platform capabilities

The page is published with `db` (storage), `user`, and `sample` with images (Claude reads pasted pages and screenshots). Opened outside claude.ai it still runs, in memory only, and says so.

## Running the tests

Requires Node 20+.

```bash
npm ci
```

```bash
npx playwright install chromium
```

```bash
npm test
```

`npm run zip` packs the extension folder into `offer-wallet-sync.zip` if you want a single file to hand to someone.

The extension tests launch Chromium with the extension loaded, serve a stand-in Chase page that loads 100 offers as it is scrolled, and check that one click delivers all of them to the app inside a framed stand-in claude.ai tab, that the account number is masked, that other claude.ai pages receive nothing, and that non-bank tabs are refused.

The app tests cover the reward math, store matching, date handling, every tab's main actions, the import flow (chunking, masking, dedupe, review, partial failures, the complete-list option), hostile and malformed data, failed saves, and phone-width layout.

## Changing the app

Edit `offer-wallet.html`, run the tests, then republish the same file to the same artifact URL. The file is body content only; the Artifact viewer wraps it in the document skeleton (see `wrap()` in `tests/harness.js`).
