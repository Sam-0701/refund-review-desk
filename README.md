# Refund Review Desk

A client-side, encrypted refund-review workbench for e-commerce operations. Refund requests are prioritized with transparent, named signals and reviewed one case at a time by a human reviewer, without sending customer data to any server.

---

## 1. Chosen vertical

**Industries** (e-commerce and retail operations), covering business analytics, workflow automation, and intelligent decision-making.

---

## 2. Problem

E-commerce and retail businesses lose significant margin to refund abuse:
- Repeated claims tied to the same delivery address across multiple accounts.
- Return parcels that arrive empty or severely underweight.
- Refund requests filed within hours of delivery.

This problem is difficult for standard supervised ML because:
1. **Confirmed abuse labels are rare and delayed** — payment chargebacks and warehouse investigations arrive weeks or months late, leaving little reliable training signal for an initial system.
2. **False positives hurt honest customers** — automatically blocking refunds frustrates legitimate high-return buyers (such as footwear shoppers) or penalizes shared addresses like hostels and offices.

---

## 3. Proposed solution

Refund Review Desk separates **ranking** from **decision-making**. An intelligent scoring engine prioritizes which claims need human attention first, while a human reviewer inspects one case at a time with full evidence and decides whether to **Approve refund**, **Deny refund**, or mark **Needs more info**. **The score only sorts the queue. It never decides a refund.**

```
Issuer page ──► score + rank cases ──► encrypted input file (.enc) + passphrase
                                              │
                                              ▼
Reviewer page: upload ► enter passphrase ► decrypt in browser ► review cases one by one
                                              │
                                              ▼
                                  encrypted results file (.enc)
                                              │
                                              ▼
Results page (team lead): upload ► enter output passphrase ► view summary ► download CSV
```

**Three pages:**
1. **Reviewer page (`/`)**: the daily review desk (Unlock → Review one case at a time → Finish & encrypted export).
2. **Issuer page (`/issuer`)**: a clearly labeled client-side demo stand-in for a server-side issuing pipeline. Generates synthetic cases, scores and ranks them, encrypts the `.enc` file, and shows both passphrases so judges can test the entire workflow without private data.
3. **Results page (`/results`)**: team lead uploads the reviewer's exported `.enc` results file, enters the output passphrase, inspects the summary and audit-sample outcomes, and downloads a formula-safe CSV.

---

## 4. Approach and logic

The scoring and ranking engine lives in `src/scoring/` as a pure, UI-independent module:

1. **Five named, explainable signals** (each returns a normalized strength in `[0, 1]` and a plain-language reason):
   - `shared_address`: normalizes delivery addresses and flags addresses shared across multiple accounts with prior empty-return findings, while skipping addresses on the **editable exception list** (hostels, offices, housing societies).
   - `many_addresses`: detects accounts cycling through an unusually high number of distinct delivery addresses in 90 days.
   - `rapid_claim`: flags refund requests submitted within hours of delivery, scaling strength by recency.
   - `short_weight`: compares returned weight against dispatch weight (respecting a configurable packaging tolerance band) and missing item counts.
   - `refund_rate_vs_peers`: compares an account's 90-day refund rate against its **category peer baseline** (e.g., footwear 28% and apparel 26% vs books 5%), preventing honest footwear buyers from being misflagged.
2. **Noisy-OR combination**: combines signal strengths `s_i` and configured weights `w_i` via `P = 1 − Π(1 − w_i · s_i)`, requiring no labeled training set.
3. **Expected-recovery ranking**: sorts cases descending by `P × refund_value − review_cost` (`review_cost` defaults to INR 40). Low or negative expected-recovery cases sink to the bottom but are never dropped.
4. **Blind audit sample**: randomly picks ~10% of low-scoring cases and mixes them into random queue positions with `audit_sample: true`. This flag is **never displayed in the Reviewer UI**, allowing the team lead to estimate missed abuse on the Results page without creating a selection bias loop.
5. **Human in the loop**: the Reviewer UI never displays bare numeric scores—only plain-language reasons, parcel weight bars, timeline gaps, customer aggregates, and prominent missing-evidence warnings. Every refund decision is made by a human.

*Why rules before ML:* Because confirmed labels are rare and delayed by weeks, transparent rule signals and category peer baselines provide immediate operational value and explainability; reviewer decisions and late chargebacks can calibrate weights or train a model in a later phase.

---

## 5. Technology stack

- **React 19 + TypeScript + Vite**: fast static single-page application with strict TypeScript checking.
- **React Router**: client-side routing for `/`, `/issuer`, and `/results`, backed by SPA rewrites in `vercel.json`, `netlify.toml`, and `public/_redirects`.
- **Web Crypto API (`crypto.subtle` + `crypto.getRandomValues`)**: all key derivation, encryption, decryption, hashing, and passphrase generation run natively in the browser with zero third-party crypto libraries.
- **IndexedDB**: encrypted local progress persistence across page reloads.
- **Vitest + React Testing Library + fake-indexeddb**: automated unit, component, and end-to-end workflow tests.
- **Client-side only by design**: zero backend, zero database, zero analytics, zero remote fonts, and a strict Content Security Policy (`connect-src 'none'`). Customer data never leaves the reviewer's browser unencrypted.

---

## 6. Working methodology

### Encryption (`src/crypto/`)
- Envelope JSON (`v: 1`, `type: "cases" | "results" | "autosave"`):
  `{ "v": 1, "type": "...", "kdf": "PBKDF2-SHA256", "iter": 600000, "salt": "<b64>", "iv": "<b64>", "ct": "<b64>" }`
- Keys are derived via **PBKDF2-SHA256** (`600,000` iterations, random 16-byte salt) and encrypted with **AES-256-GCM** (random 12-byte IV per encryption).
- The canonical envelope header (every field except `ct`) is bound as AES-GCM **Additional Authenticated Data (AAD)**, so modifying any header byte, salt, IV, or ciphertext fails decryption with a single uniform message: `"Wrong passphrase, or the file has been altered."`
- Passphrases use `crypto.getRandomValues` with unbiased rejection sampling to generate 20 characters formatted as `XXXX-XXXX-XXXX-XXXX-XXXX`.

### Autosave (`src/state/autosave.ts`)
- On unlock, an AES-256-GCM key is derived from the reviewer's passphrase and a session salt (`600,000` PBKDF2 iterations).
- After every decision or debounced note edit, session progress and the original encrypted input are written to IndexedDB keyed by the **SHA-256 hex digest** of the input `.enc` bytes, with progress encrypted under AES-256-GCM and a fresh random IV.
- Reopening the same file offers **Resume** or **Start over**; exporting results automatically clears IndexedDB autosave and locks the session read-only. A **Clear saved progress** button is always available for shared machines.

### IST Date Gate (`src/data/dateGate.ts`)
- All daily file dates are evaluated in **IST (`Asia/Kolkata`)**.
- Unlocking a file dated for another day is blocked with no override (`"This file is for 7 Dec. Today is 8 Dec. Ask your lead for today's file."`).
- **Midnight grace rule**: if encrypted saved progress exists in IndexedDB for yesterday's file, resuming and exporting remain allowed for up to **12 hours after midnight IST** (`MIDNIGHT_GRACE_HOURS = 12`).

### CSV Injection Guard (`src/csv/exportCsv.ts`)
- Cells starting with `=`, `+`, `-`, `@`, tab (`\t`), or carriage return (`\r`) are prefixed with `'`, and commas, quotes, and newlines are escaped per RFC 4180.

---

## 7. Try it in 60 seconds

1. Open the deployed URL (starts on the **Reviewer** page `/`).
2. Click **No file? Generate a demo file** (or **Issuer demo** in the top navigation) to open `/issuer`.
3. Keep the defaults (or adjust reviewer ID, case count, seed, or exception addresses) and click **Generate encrypted case file**.
4. Copy the **Input passphrase** and click **Download cases_YYYY-MM-DD_R-014.enc** (keep the **Output passphrase** handy—or copy it after reviewing).
5. Return to the **Reviewer** page (`/`), drop or choose the downloaded `.enc` file, paste the **Input passphrase**, and press **Enter** or click **Unlock**.
6. Review cases one at a time using the left/right buttons or keyboard **ArrowLeft** / **ArrowRight** keys. Try approving, denying (select a reason code), and flagging **Needs more info** (enter a note).
7. Reload the page mid-review to verify encrypted IndexedDB resume, then click **Finish and export** → **Download results**.
8. Open the **Results** page (`/results`), upload the exported `results_YYYY-MM-DD_R-014.enc` file, enter the **Output passphrase** from step 4, inspect the summary (including blind audit sample rows), and click **Download CSV**.

---

## 8. Testing

### Automated tests (`npm test`)
All automated tests run via Vitest (`tests/`):
- `tests/crypto.test.ts`: AES-GCM round trip, distinct ciphertexts per encryption, wrong passphrase rejection, byte-flip tampering on `ct`/`iv`/`salt`/header AAD, `cases` vs `results` envelope mismatch, low-iteration rejection, SHA-256 digest, passphrase format/alphabet/uniqueness.
- `tests/scoring.test.ts`: all 5 signals (`shared_address`, `many_addresses`, `rapid_claim`, `short_weight`, `refund_rate_vs_peers`), exception-list bypass, noisy-OR `[0, 1]` bounds, expected-recovery ranking, fixed-seed ranking quality (`>= 70%` injected abuse in top 10), zero PII/truth leakage in exported cases.
- `tests/dateGate.test.ts`: IST timezone boundary handling, yesterday/tomorrow blocking, 12-hour midnight grace window for saved progress.
- `tests/review.test.ts`: denial requires reason code, needs-info requires note, pending cases preserved in export with matching row count, SHA-256-keyed IndexedDB encrypted autosave and cleanup.
- `tests/keyboard.test.tsx`: ArrowLeft/ArrowRight navigation disabled when text fields have focus, bare score and `audit_sample` hidden in `CaseCard`.
- `tests/csv.test.ts`: neutralization of `=`, `+`, `-`, `@`, `\t`, `\r` formula prefixes and RFC 4180 quoting/escaping.
- `tests/e2e.test.ts`: full Issuer → Reviewer → Autosave → Export → Results → CSV integration test.

Run locally:
```bash
npm install
npm test
npm run build
```

### Manual end-to-end checklist
- [ ] Generate today's `.enc` file on `/issuer` and copy both passphrases.
- [ ] On `/`, enter a wrong passphrase and verify uniform rejection (`"Wrong passphrase, or the file has been altered."`).
- [ ] Unlock with the correct input passphrase (both **Enter** and **Unlock** button).
- [ ] Make decisions across several cases, reload the browser tab, and resume saved progress.
- [ ] Verify ArrowLeft/ArrowRight keys move between cases and do not move cases while typing inside the note box.
- [ ] Export encrypted results on the Finish screen and confirm autosave clears and session locks read-only.
- [ ] Open the exported `.enc` on `/results` with the output passphrase, inspect the table, and download the CSV.
- [ ] Verify in DevTools Network tab that zero requests transmit case data.

---

## 9. Assumptions and limitations

- **Client-side only**: there is no live visibility for the team lead, no mid-day case reassignment, and no server-side audit log.
- **Tamper protection is authenticated encryption, not a digital signature**: anyone holding a file's passphrase can decrypt and re-encrypt it. The `output_passphrase` is embedded in the encrypted input file so the reviewer never has to relay it manually, meaning a determined user with browser developer tools could extract it.
- **Device clock date gate**: the IST `file_date` check relies on the local device clock, which a user could change. Accepted limitation for a client-side MVP.
- **Passphrase strength carries the security**: because all application source code is public, security depends entirely on the high-entropy random passphrases (`~99.1 bits` over a 31-character unambiguous alphabet excluding `0/O/1/I/L`).
- **Synthetic data**: the Issuer page stands in for a server-side pipeline that would join real order, courier, warehouse, and payment data.
- **Rules before ML**: confirmed abuse labels are rare and delayed, so explainable rules and peer baselines come first.
- **Evidence scope**: photos are out of scope for this MVP; evidence is structured text, timestamps, and weights.
- **Implementation choices**:
  - Used a 31-character unambiguous uppercase+digit alphabet (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, excluding `0/O/1/I/L`) with rejection sampling (`~99.1 bits` of entropy across 20 characters).
  - Derived a session-scoped AES-256-GCM autosave key once on unlock (600,000 PBKDF2 iterations) so per-decision IndexedDB saves stay instantaneous without weakening key derivation.
  - Applied strict Content-Security-Policy (`connect-src 'none'`, `default-src 'self'`) via build-time `<meta>` injection plus HTTP headers in `vercel.json` and `netlify.toml`, while keeping Vite dev HMR working locally.
  - Used system humanist sans-serif typography with `tabular-nums` to avoid external font requests and keep the repository minimal.

---

## 10. Next phase (roadmap, not built in MVP)

- **Learning loop**: feed reviewer decisions and delayed chargebacks back into signal weight calibration and supervised models.
- **Server-side issuing & signed results**: join live warehouse/courier data server-side and sign exported results with an asymmetric key the reviewer never holds.
- **Operations metrics dashboard**: track confirmed-case rate per review, reviewer minutes per case, wrongly flagged customer complaints, and flag rates across regions and categories for fairness monitoring.
- **Rich evidence & workflow controls**: return inspection photos, live lead dashboard, mid-day case reassignment, and an audited rules configuration editor.

