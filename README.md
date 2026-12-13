# BriefReady

Clear briefs before work begins. Paste a client's project request and get a draft brief that separates what is Confirmed, Unclear and Missing, quotes the client's exact words, and lists questions to send back.

Team Dibba (CodeEncoders Hackathon): Tejaswi Kumar Jha and Punam Chavan

- Live demo: https://punam-c-byte.github.io/BriefReady/
- Source code: https://github.com/Punam-c-byte/BriefReady

## What it does
1. Paste request: one client email or chat message.
2. Review gaps: each point is labelled Confirmed, Unclear or Missing. Confirmed and Unclear items quote the client's exact words, and clicking a card highlights that quote in the original text.
3. Edit brief: an editable draft brief and deliverables checklist.
4. Copy questions: a ranked list of questions (biggest blockers first) to copy and send to the client.

Principle: an assumption is never presented as a fact.

## How it works
Plain HTML, CSS and JavaScript running in the browser. There is no server, no AI model, no external API and no stored data.

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `styles.css` | Layout and styling |
| `rules.js` | Rule engine: vague-word dictionary (9 groups), Confirmed phrase rules, five decision areas (pages, features, deadline, content, definition of done), question ranking, brief builder |
| `app.js` | UI: rendering, highlighting, filter tabs, copy buttons |

Every result traces back to a regex rule, and each quote is checked against the original text.

## Run locally
Download or clone the repo and open `index.html` in a browser. Nothing to install.

## Improvements since Round 1
1. Larger vague-word dictionary (accuracy).
2. Ranked client questions (prioritisation).
3. Click-to-highlight exact quotes in the original request (trust).

## Known limitations
- Only phrases listed in the dictionary or rules are detected, so read the original text too.
- English only.
- Some overlapping phrases can hide matches.
  
## Disclosure and contributions
AI tools used, tools and libraries, and each team member's contribution are listed in the Round 2 submission deck (PDF).


