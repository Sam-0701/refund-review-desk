# Refund Review Desk: Build Specification

**Purpose of this document:** a complete brief for an AI coding agent (Antigravity) to build, test, and deploy this application for a hackathon. Read all of it before writing code. Where the brief is silent, choose the simplest option that satisfies the hard requirements in section 1 and note the choice in the README.

---

## 1. Hackathon hard requirements (non-negotiable)

Theme: **Campus & Industries: Building Smarter Ecosystems.** We chose the **Industries** vertical.

| Requirement | What it means for this build |
|---|---|
| Functional, deployable app | Must do real work, not a UI-only prototype. Real encryption, real scoring, real decisions, real export. |
| Public deployment link | Deploy to Vercel or Netlify. **Do not use a `gh-pages` branch** (see below). |
| Public GitHub repo | Visibility must be PUBLIC. |
| **One branch only** | Keep everything on `main`. Never create other branches, and never use a deploy method that creates one (for example a `gh-pages` branch). If using GitHub Pages, deploy through GitHub Actions' Pages artifact flow. |
| Repo under 10 MB | No large datasets, no committed `node_modules`, no images beyond small SVGs. |
| Max 2 submission attempts | Test everything, including the deployed URL, before submitting. |
| README.md | Must cover: chosen vertical, identified problem, proposed solution, approach and logic, technology stack, working methodology, assumptions. See section 15. |
| Regular commits | Commit and push to `main` at each milestone in section 16. |

**Evaluation weighting (use this to prioritise effort):**
- **High:** problem alignment, working functionality and real usability, intelligent decision logic, practical value.
- **Medium:** code quality, **security and responsible implementation**, efficiency, **testing and reliability**.
- **Low:** UI polish, accessibility, documentation, extras.

---

## 2. Vertical and problem

**Vertical:** Industries, covering business analytics, workflow automation, predictive analytics, and intelligent decision-making.

**Problem:** E-commerce and retail businesses lose money to refund abuse: repeated claims tied to the same delivery address, returns that arrive empty or underweight, and refund requests filed within hours of delivery. Confirmed abuse is rare and chargebacks arrive weeks or months late, so a trained model has almost nothing to learn from. Blocking refunds automatically also harms honest customers.

**Solution:** a system that **scores and ranks** refund requests with transparent, named rules, then gives a human reviewer one case at a time with the evidence, so the reviewer can approve or deny the refund or ask for more information. **The score only sorts the queue. It never decides a refund.**

---

## 3. Solution overview

The product is entirely **client-side**: no backend, no database, no login, no network calls with customer data. Customer data stays in the reviewer's browser and travels only as encrypted files.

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

1. **Reviewer page (`/`)**: the main product, specified in sections 5 and 6.
2. **Issuer page (`/issuer`)**: generates a synthetic day's cases, scores and ranks them, encrypts the file, and shows both passphrases. **This page exists so judges can try the whole system without our private data.** It is also where the "intelligent decision-making" lives (section 7). Label it clearly as a demo stand-in for a server-side pipeline.
3. **Results page (`/results`)**: the team lead uploads the reviewer's encrypted results file, enters the output passphrase, sees a summary table, and downloads a CSV.

> **Important demo constraint:** input files are blocked if dated for a different day (section 5). A sample file committed to the repo would therefore be rejected by judges on any later date. **Do not commit a static sample file.** Always generate a fresh file dated today via the Issuer page. Add a visible "No file? Generate a demo file" link on the Reviewer page that goes to the Issuer page.

---

## 4. Users

- **Reviewer:** receives one encrypted file per day containing their assigned cases and a passphrase sent through a separate channel. Approves, denies, or flags cases, then returns the encrypted results.
- **Team lead / issuer:** produces the daily files and reads the results.

No accounts. Identity is the `reviewer_id` inside the encrypted file.

---

## 5. Reviewer page: behaviour in detail

### Screen 1: Unlock

- Centre of the page: one bordered box.
  - **Before upload:** a drop zone ("Drop today's case file here, or choose a file"). Accept only `.enc`.
  - **After upload:** the box shows the **file name**, with a **passphrase field** below it (masked, with a show/hide toggle) and an **Unlock** button.
- **Enter key and the Unlock button do the same thing.**
- Key derivation is deliberately slow. Show "Decrypting…" and ignore repeat presses until it finishes.
- **Wrong passphrase or altered file:** show one message: "Wrong passphrase, or the file has been altered." Never say which. After 3 failures, add an increasing delay between attempts (cosmetic, but shows intent).
- **Validation after decryption** (each failure shows a plain message and stops):
  - Schema and required columns present.
  - `file_date` equals today's date **in IST (Asia/Kolkata)**. If not, **block with no override**: "This file is for 7 Dec. Today is 8 Dec. Ask your lead for today's file."
  - Row count matches the `row_count` in the file's metadata.

### Screen 2: Review

- One case in the **middle of the screen**, with **left and right arrow buttons on either side**.
- **Left/Right arrow keys do the same as the buttons.** Traversal is in **ranked order only**, with no jump list.
- **Disable the keyboard shortcuts while a text field has focus**, otherwise arrow keys will move the cursor in the note box and also change the case.
- Top bar: file date, reviewer ID, counter ("Case 12 of 40"), and progress ("9 decided").
- **Case card shows:**
  - Case ID, refund value, product category, rank.
  - **Why flagged:** the plain-language reasons (for example "Delivery address shared with 2 other accounts that had empty-return findings in the last 90 days").
  - **Timeline:** order, dispatch, delivery, refund request, with the gap in hours between delivery and request.
  - **Weight comparison:** a small bar pair showing dispatch weight against returned weight. This is the signature visual of the app. Keep it simple and clearly labelled.
  - Item count dispatched vs returned.
  - Customer history summary (past refunds, account age).
  - **Missing evidence** list (for example "No delivery proof on file"). Make it visually prominent, since missing evidence often means courier error and not abuse.
- **Decision buttons (exact wording):**
  - **Approve refund**
  - **Deny refund**: requires a **reason code** (`shared_address`, `short_weight_or_empty_return`, `rapid_claim`, `refund_pattern`, `other`) and allows an optional note.
  - **Needs more info**: requires a note. These go back to the team lead.
- The chosen decision is shown as a filled state. Reviewers can **change a decision until they export**.
- Arrows never skip silently. Undecided cases stay "Pending".

### Screen 3: Finish

- Reached by a "Finish and export" button (always available) and by the last case's forward arrow.
- Shows counts: approved, denied, needs more info, pending, plus the positions of any undecided cases so the reviewer can go back.
- If any remain pending, warn before export. Pending cases are exported with status `pending`, never dropped.
- **Download results** produces an **encrypted** `.enc` file. State plainly: "This file can only be opened in the Results page with the output passphrase." After export, the session is locked read-only and autosave is cleared.

---

## 6. File formats and cryptography

### Envelope (both file types)

```json
{ "v": 1, "type": "cases" | "results", "kdf": "PBKDF2-SHA256", "iter": 600000,
  "salt": "<b64>", "iv": "<b64>", "ct": "<b64>" }
```

- Use the **Web Crypto API** only (no hand-rolled crypto).
- Key derivation: **PBKDF2-SHA256, at least 600,000 iterations**, random 16-byte salt.
- Cipher: **AES-256-GCM**, random 12-byte IV per encryption.
- Pass the envelope header fields (everything except `ct`) as **additional authenticated data**, so changing the header also breaks decryption.
- AES-GCM authentication is the tamper protection: any edit to the file fails decryption. Do not describe this as stronger than it is (see section 18).

### Passphrase generation

- Generate with `crypto.getRandomValues`, never `Math.random`.
- Format: 20 characters in groups of 4 (`K7QM-2XPD-9FTA-WH3N-RZ4C`) from an unambiguous 32-character alphabet (no `0/O`, `1/I/L`). That gives about 100 bits of entropy.
- The Issuer page generates **two** passphrases per file: one for the input file (given to the reviewer), one for the output (kept by the lead).

### Input plaintext (inside `ct`): JSON

```json
{ "meta": { "file_id": "...", "file_date": "YYYY-MM-DD", "reviewer_id": "R-014",
            "row_count": 40, "output_passphrase": "<random>", "issued_at": "ISO-8601" },
  "cases": [ { ...one object per row, columns below... } ] }
```

The **output passphrase is embedded in the encrypted input**, so the reviewer never sees or relays it. The app uses it silently at export. (Limit: a determined reviewer with developer tools could extract it. See section 18.)

**Case columns (logical CSV schema, ranked order):**

| Column | Notes |
|---|---|
| `rank` | 1 = review first |
| `case_id` | unique |
| `order_id` | |
| `refund_value` | INR |
| `category` | footwear, apparel, electronics, books, home, beauty |
| `score` | 0 to 1 |
| `reasons` | array of plain-language strings |
| `order_ts`, `dispatch_ts`, `delivery_ts`, `request_ts` | ISO-8601 |
| `dispatch_weight_g`, `returned_weight_g` | grams |
| `items_dispatched`, `items_returned` | integers |
| `delivery_proof` | `photo`, `otp`, `none` |
| `customer_refunds_90d`, `customer_orders_90d`, `account_age_days` | integers |
| `missing_evidence` | array of strings |
| `audit_sample` | boolean, **never displayed** |

### Output plaintext (inside `ct`): JSON, converted to CSV by the Results page

```json
{ "meta": { "file_id": "...", "input_sha256": "...", "reviewer_id": "R-014", "file_date": "...",
            "exported_at": "ISO-8601", "row_count": 40,
            "counts": { "approved": 0, "denied": 0, "needs_info": 0, "pending": 0 } },
  "rows": [ { "case_id": "", "status": "approved|denied|needs_info|pending",
              "reason_code": "", "note": "", "decided_at": "", "audit_sample": false } ] }
```

- `row_count` must equal the input's, so a missing case is detectable.
- **CSV injection:** when producing the CSV, prefix any cell beginning with `=`, `+`, `-`, `@`, tab, or carriage return with a single quote. Also quote and escape commas, quotes, and newlines correctly.

---

## 7. Scoring and ranking engine (Issuer side)

This is the "intelligent decision-making" the judges score. Build it as a **pure, well-tested module** (`src/scoring/`), separate from the UI. Every rule is **named, explainable, and configurable**.

### Signals (each returns a strength from 0 to 1 and a plain-language reason)

| Signal | Logic |
|---|---|
| `shared_address` | Normalise delivery addresses, group accounts by address, and fire when several accounts at one address have refund outcomes. **Skip addresses on the exception list** (hostels, offices, housing societies). |
| `many_addresses` | One account using an unusually high number of distinct delivery addresses. |
| `rapid_claim` | Refund requested within a few hours of delivery. Scale strength by how quick. |
| `short_weight` | Returned weight far below dispatch weight, or item count lower than dispatched. Tolerance band for packaging variance. |
| `refund_rate_vs_peers` | Account's refund rate compared with the **category peer baseline** (footwear and apparel return far more than books). Use a z-score or ratio, capped. |

### Combining

- Combine with a **noisy-OR**: `P = 1 − Π(1 − wᵢ·sᵢ)`, with weights `wᵢ` in a config file. Simple, explainable, and needs no training data.
- Rank by **expected recovery**: `P × refund_value − review_cost`. `review_cost` is a config constant (default INR 40). Cases with negative expected recovery fall to the bottom but are **not dropped**.
- Every case carries its top fired reasons. **Never display a bare score.**
- Do **not** train an ML classifier. State in the README why: confirmed labels are rare and delayed, so rules and peer baselines come first, with a classifier as a later phase.

### Blind audit sample

- Pick about 10% of **low-scoring** cases at random and **mix them into the ranked queue at random positions**. Set `audit_sample: true` in the data, **never show it in the UI**. This estimates what the queue misses and avoids the feedback loop where the model only learns from what it surfaced.

### Exception list

- A small editable list on the Issuer page (hostel, office, society addresses). Addresses on it do not trigger `shared_address`. This prevents the most common false positive.

---

## 8. Synthetic data generator

- Seeded random generator (accept a seed so tests are reproducible).
- Default 40 cases per file, with a configurable count.
- Realistic base population plus **injected abuse patterns**:
  - Groups of accounts at one address with empty-return findings.
  - A single account cycling through many addresses.
  - Refunds filed within 1 to 3 hours of delivery.
  - Returned weight at 10 to 40% of dispatch weight.
- Also inject **legitimate look-alikes** so the demo is honest: a hostel address with many honest accounts (on the exception list), an honest high-return footwear buyer, a courier error with no delivery proof.
- Keep a hidden `is_injected_abuse` flag **inside the generator only** (not written to the file) so tests can check the ranking quality.
- Output must be small (kilobytes), generated in-browser. Do not commit data files.

---

## 9. Autosave

- Save after **every decision** (and note edit, debounced) to **IndexedDB**.
- **Key by the SHA-256 of the input file bytes**, so progress resumes only with the same file.
- Store progress **encrypted** with a key derived from the passphrase, so nothing readable sits in the browser. Store the encrypted input file too, so resuming needs only the passphrase.
- On reopening the same file: "Resume your saved progress?" with Resume or Start over.
- **Clear on successful export.** Provide a visible **"Clear saved progress"** button for shared computers.
- **Midnight rule:** a fresh unlock is blocked if the file date is not today (IST). If saved progress exists for a file dated yesterday, allow resume and export for up to **12 hours after midnight IST** (a named constant) so a late reviewer does not lose a day's work.

---

## 10. Security and responsible implementation (Medium-impact criterion: do this well)

- **No network requests** with case data. No analytics, no third-party scripts, no remote fonts. Self-host fonts or use system fonts.
- Add a strict **Content-Security-Policy** (`default-src 'self'`; no inline script).
- Never log decrypted data to the console. Clear decrypted data and the passphrase from memory/state on lock, finish, or page close.
- Mask what the reviewer does not need: show customer history as aggregates, never names, phone numbers, or full addresses. (The synthetic data should contain none.)
- Escape all case text when rendering (React does this by default; never use `dangerouslySetInnerHTML`).
- CSV injection guard (section 6).
- Dependencies: keep few, pin versions, run `npm audit` before submission.
- Fairness note in the README: monitor flag rates across regions and categories in a later phase, and limit signals to behaviour, not personal attributes.
- **Human in the loop:** state in the UI and README that the score never blocks or pays a refund.

---

## 11. Design

### Palette (use exactly these as the brand colours)

| Name | Hex | Role |
|---|---|---|
| Pale Burnt Lake | `#802626` | Borders, arrows, headline, primary buttons, focus ring |
| Buffy Citrine | `#96874d` | Accents only: progress fill, selected-state highlight, dividers |
| Grayish Lavender | `#b5b1d8` | Page background and case card |
| Text dark (derived) | `#2a0d0d` | All body text. Derived from the Burnt Lake hue for contrast. |
| White | `#ffffff` | Text on Burnt Lake buttons |

**Contrast rules (verify with a checker before shipping):**
- `#802626` on `#b5b1d8` is about 4.6:1. Acceptable for large text and borders. Use `#2a0d0d` for body text.
- White on `#802626` is about 9:1. Good for button labels.
- `#802626` on `#96874d` is about 2.6:1 and lavender on citrine is below 2:1. **Never place text on Citrine** unless it is `#2a0d0d` (about 5:1 or better).

### Decisions must not rely on colour alone

The palette has no green and red pair. Distinguish the three decision buttons by **label and icon** (check, cross, question mark as small inline SVGs). The chosen one gets a filled background plus a visible "Selected" label.

### Typography and layout

- One or two typefaces maximum, with a clear type scale. Prefer a humanist sans for UI and tabular numerals for money and weights. Line length under 80 characters.
- Sentence case. Plain verbs. No all-caps eyebrow labels, no spaced em dashes, no arrow glyphs appended to buttons.
- Layout: single centred column. Case card in the middle, arrow buttons vertically centred on each side, decision buttons beneath the card, top bar for context.
- The weight comparison bar is the one distinctive visual. Keep everything else quiet. No scroll-triggered animation. Motion only in response to an action (a decision being recorded).
- **Copy:** buttons say exactly what they do and keep the same name everywhere ("Approve refund" gives a message "Refund approved"). Errors say what went wrong and how to fix it.

### Accessibility floor

- Fully keyboard operable, visible focus ring, logical tab order.
- Passphrase field has a label and show/hide toggle. Status messages use `aria-live`.
- `prefers-reduced-motion` respected.
- Works at mobile width (cards stack, arrows move below the card).

---

## 12. Suggested stack and structure

- **React + Vite + TypeScript**, **Vitest** for tests. (If the agent prefers plain TypeScript with Vite, that is acceptable.)
- **Web Crypto API** for all cryptography. Minimal other dependencies (a router is enough).
- Deploy to **Vercel or Netlify** (static build).

```
src/
  crypto/        derive key, encrypt, decrypt, passphrase generator, envelope
  scoring/       signals, combine, rank, config, exception list
  data/          synthetic generator (seeded), schema types and validation
  state/         review session, autosave (IndexedDB)
  csv/           CSV export with injection guard
  pages/         Reviewer, Issuer, Results
  components/    CaseCard, WeightBar, Timeline, DecisionBar, UnlockBox
tests/
README.md
```

---

## 13. Testing (Medium-impact criterion: include these)

Write automated tests and **list them in the README**.

- **Crypto:** round trip succeeds; wrong passphrase fails; flipping any byte of `ct`, `iv`, `salt`, or header fails; two encryptions of the same data differ.
- **Passphrase:** correct length, alphabet, and uniqueness across many generations.
- **Scoring:** each signal fires on a crafted case and not on a clean one; exception-list addresses do not trigger `shared_address`; noisy-OR stays within 0 to 1; ranking order follows expected recovery.
- **Ranking quality:** with a fixed seed, at least 70% of the top 10 cases are injected abuse (threshold tuned once, then fixed).
- **Date gate:** a file dated yesterday or tomorrow in IST is blocked; today passes; the midnight grace rule behaves as specified.
- **CSV export:** cells starting with `=`, `+`, `-`, `@` are neutralised; commas, quotes, and newlines are escaped.
- **Review logic:** deny without reason code is rejected; needs-info without note is rejected; pending cases appear in export; row count matches the input.
- **Keyboard:** arrow keys do not navigate while a text field is focused.
- **Autosave:** progress resumes only for the same file hash; clears after export.

Add a short **manual end-to-end checklist** to the README (generate file, unlock with wrong then right passphrase, decide, reload and resume, export, open in Results).

---

## 14. Deployment and repository rules

1. Create a new **public** repo. Clone it into the agent workspace.
2. Work only on **`main`**. Do not create branches.
3. Add `.gitignore` for `node_modules` and `dist`. Keep the repo well under 10 MB.
4. Commit and push at each milestone.
5. Connect the repo to Vercel or Netlify for a static deploy. Confirm the deployed site works end to end, **using the deployed URL, not localhost**, including the Issuer to Reviewer to Results loop.
6. Run `git branch -a` and confirm there is only one branch, then check the repo size, before submitting.
7. Only 2 submissions are allowed. Do not submit until section 17 is fully ticked.

---

## 15. README.md requirements

Include these headings, matching the submission requirements:

1. **Chosen vertical:** Industries (e-commerce and retail operations).
2. **Problem:** refund abuse, why it is hard (rare confirmed labels, delayed chargebacks, cost of false positives).
3. **Proposed solution:** the three pages and the end-to-end flow, with the diagram from section 3.
4. **Approach and logic:** the signals, noisy-OR combination, expected-recovery ranking, blind audit sample, exception list, human in the loop.
5. **Technology stack:** and why (client-side only for privacy).
6. **Working methodology:** how the encryption works, how autosave works, how the date gate works.
7. **Try it in 60 seconds:** the exact steps for a judge: open the deployed link, go to Issuer, generate today's file, copy the input passphrase, return to the Reviewer page, upload, unlock, review, export, open in Results with the output passphrase.
8. **Testing:** what is tested and how to run it.
9. **Assumptions and limitations:** section 18.
10. **Next phase:** section 19.

---

## 16. Build order (commit after each)

1. Project scaffold, palette tokens, base layout, deploy a blank page to confirm the pipeline works.
2. Crypto module with tests.
3. Synthetic generator and scoring engine with tests.
4. Issuer page: generate, score, rank, encrypt, show passphrases, download.
5. Reviewer unlock screen with date gate and validation.
6. Review screen: case card, weight bar, decisions, keyboard navigation.
7. Autosave and resume.
8. Finish screen and encrypted export.
9. Results page: decrypt, summary, CSV download with injection guard.
10. Accessibility pass, mobile pass, `npm audit`, README.
11. Final deploy and full end-to-end test on the live URL.

---

## 17. Acceptance checklist (all must pass before submitting)

- [ ] Public repo, one branch (`main`), under 10 MB.
- [ ] Live URL works for the full loop: Issuer, Reviewer, Results.
- [ ] Wrong passphrase and an edited file are both rejected with the same message.
- [ ] A file dated for another day is blocked with no override.
- [ ] Enter and the Unlock button both unlock.
- [ ] Arrow keys navigate in ranked order and are disabled while typing in the note box.
- [ ] Deny requires a reason code; Needs more info requires a note.
- [ ] Decisions can be changed until export; pending cases export as `pending`.
- [ ] Reload mid-review offers to resume; export clears saved progress; "Clear saved progress" works.
- [ ] Exported file is encrypted and opens only in the Results page with the output passphrase.
- [ ] Results CSV neutralises formula-leading cells.
- [ ] Every case shows plain-language reasons; no bare scores anywhere.
- [ ] Audit-sample flag is never visible in the reviewer UI.
- [ ] No network requests carry case data (check the browser network tab).
- [ ] All automated tests pass.
- [ ] Colour is not the only way decisions are distinguished; contrast checked.
- [ ] README has every heading in section 15.

---

## 18. Assumptions and known limitations (state honestly in the README)

- **Client-side only.** There is no live visibility for the lead, no mid-day reassignment, and no server-side audit log.
- **Tamper protection is authenticated encryption, not a signature.** Anyone with the passphrase can decrypt and re-encrypt. The output passphrase is embedded in the input file, so a determined reviewer using developer tools could extract it. Next phase: sign results with a key the reviewer never holds.
- **Date gate uses the device clock**, which a user can change. Accepted limit for a client-side MVP. Time zone fixed to IST.
- **Passphrase strength carries the security.** The site's code is public, so only the passphrase protects the data. Hence the long random passphrases.
- **Data is synthetic.** The Issuer page stands in for a server-side pipeline that would join order, courier, warehouse, and payment data.
- **Rules before ML**, because confirmed labels are rare and delayed.
- Photos are out of scope for the MVP. Evidence is structured text and weights.

---

## 19. Next phase (mention in the README, do not build)

- Learning loop: reviewer decisions and late chargebacks adjust signal weights.
- Server-side issuing with real data joins and signed results.
- Metrics page: confirmed-case rate per review, reviewer minutes per case, wrongly flagged complaints, flag rates by region.
- Evidence images, lead dashboard, case reassignment, and a rules editor with an audit trail.