# BriefReady

BriefReady turns one pasted client email or chat message into an editable draft brief. It marks matched details as **Confirmed**, **Unclear**, or **Missing**, keeps source quotes available for review, ranks questions, compares a client reply, and exports a Markdown kickoff brief.

- **Live project:** https://punam-c-byte.github.io/BriefReady/
- **Source repository:** https://github.com/Punam-c-byte/BriefReady
- **Team:** Tejaswi Kumar Jha (Team Lead) and Punam Chavan

The published project is a static browser app. Request text is processed in the page; the app has no backend, account, or AI/API call. A demo email is preloaded on open. Reloading discards the current request and restores that demo email.

## Features

- Deterministic phrase rules sort recognized text into Confirmed, Unclear, and Missing results across core decision areas.
- Exact source spans power the quote-integrity check and bidirectional card/source highlighting.
- Ranked clarification questions, a confirmed-only editable brief, and a read-only checklist.
- **Round 3 improvement 1 — Client reply and diff mode:** compares a reply with the original request and separates resolved answers, open items, and possible new scope.
- **Round 3 improvement 2 — Reply composer and scope readiness score:** provides a weighted score and fixed reply templates. Quoted snippets come from the client message; surrounding template wording is fixed text.
- **Round 3 improvement 3 — Project-type packs and Markdown export:** Website, Online store, Mobile app, and Landing page packs add targeted rules and decision areas; export creates a standalone `.md` kickoff brief.
- Empty-state guards, repeated-action handling, literal-text rendering, keyboard focus styles, reduced-motion support, and responsive layout.

## Run locally

Requirements: Node.js 18 or later for core rule/reply tests (Node.js 20 or later for Playwright browser tests and PDF generation). The browser app itself has no runtime dependencies or build step.

```bash
git clone https://github.com/Punam-c-byte/BriefReady.git
cd BriefReady
```

Open `index.html` in a modern browser, or run a local static server:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

## Tests

The rule and reply tests use Node's built-in test runner:

```bash
node --test tests/rules.test.js tests/reply.test.js
```

To run the full suite, including the Chromium UI test:

```bash
npm install
npx playwright install chromium
npm test
```

The app's runtime remains dependency-free; Playwright is a development-only test dependency.

To regenerate the product PDF from the HTML deck after the Playwright setup above:

```bash
npm run build:pdf
```

The generated file is `docs/BriefReady_Round3_Product.pdf`.

## Architecture

1. `index.html` provides the accessible page structure and `styles.css` supplies the responsive interface.
2. `app.js` coordinates input, browser state, event handlers, rendering, and export actions.
3. `rules.js` applies deterministic phrase and project-pack rules and returns source offsets for extracted quotes.
4. `reply.js` computes readiness, compares client replies, builds fixed-template drafts, and formats Markdown exports.
5. The app renders client text as text nodes (`textContent` / `createTextNode`); it does not send request text to a server.

## Known limitations

- English phrase rules cover listed patterns only. Informal negations such as “we don't need a blog” and unusual phrasing may be missed; review the original message.
- The app handles one message at a time and does not preserve conversation history.
- Dates are matched by simple patterns; conflicting dates are not reconciled automatically.
- The checklist is a read-only summary. The editable artifact is the brief textarea.
- No user research has been completed yet; usability claims are based on internal checks.

## Team and tool disclosure

Team Dibba lists Tejaswi Kumar Jha as Team Lead and Punam Chavan as team member. This README records roles and handles from the project materials; it does not claim per-person file attribution. VS Code, ChatGPT, and Claude supported editing, research, analysis, and documentation. BriefReady itself uses deterministic rules and makes no AI calls.
