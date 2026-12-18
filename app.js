(function () {
  'use strict';

  const Rules = window.BriefReadyRules;
  const Reply = window.BriefReadyReply;

  const SAMPLE_REALISTIC_EMAIL = [
    'Hi Tejaswi,',
    '',
    'We need to redesign and launch a modern 5-page website for our consulting practice before our trade show on May 20. Right now our old site feels dated, so we want something clean, professional, and mobile-friendly that looks great on both desktop and phone.',
    '',
    'For pages, we definitely need Home, About, Services, Pricing, and a Contact page with a contact form and newsletter signup. Ideally it should be built in WordPress and be easy to update.',
    '',
    'We will provide the logo and initial copy next week, though we might need help with stock photos, hosting setup, etc. Can you take this on ASAP and let us know what you need to get started?',
    '',
    'Thanks,',
    'Maya'
  ].join('\n');

  const SAMPLE_SHORT = 'Build a modern website quickly.';

  const SAMPLE_REPLY = [
    'Hi Tejaswi,',
    '',
    'Thanks for the questions. The site must go live on 20 May at the latest. We want something clean, like our printed brochure, in our brand colours. The pages are as listed, and we will also add a blog page. We will provide all photos ourselves, and our domain is on GoDaddy. Final approval by Maya before launch.',
    '',
    'Thanks,',
    'Maya'
  ].join('\n');

  const $ = (id) => document.getElementById(id);

  const el = {
    input: $('request-input'),
    packSelect: $('pack-select'),
    packLabel: $('pack-label'),
    analyzeBtn: $('analyze-btn'),
    loadEmailBtn: $('load-email-btn'),
    loadShortBtn: $('load-short-btn'),
    clearBtn: $('clear-btn'),
    integrityBadge: $('quote-integrity-badge'),
    sourceView: $('source-highlight-view'),
    countConfirmed: $('count-confirmed'),
    countUnclear: $('count-unclear'),
    countMissing: $('count-missing'),
    readinessScore: $('readiness-score'),
    readinessLabel: $('readiness-label'),
    readinessMeter: $('readiness-meter'),
    readinessFill: $('readiness-fill'),
    readinessChips: $('readiness-chips'),
    filterTabs: Array.from(document.querySelectorAll('.tab-btn')),
    reviewList: $('review-items-list'),
    briefEditor: $('brief-editor'),
    checklist: $('confirmed-checklist'),
    questionsList: $('questions-list'),
    copyBriefBtn: $('copy-brief-btn'),
    copyChecklistBtn: $('copy-checklist-btn'),
    copyMdBtn: $('copy-md-btn'),
    downloadMdBtn: $('download-md-btn'),
    copyQuestionsBtn: $('copy-questions-btn'),
    toast: $('toast'),
    staleNote: $('brief-stale-note'),
    // reply check
    replyInput: $('reply-input'),
    loadReplyBtn: $('load-reply-btn'),
    clearReplyBtn: $('clear-reply-btn'),
    compareBtn: $('compare-btn'),
    replySummary: $('reply-summary'),
    replyResults: $('reply-results'),
    scoreBefore: $('score-before'),
    scoreBeforeFill: $('score-before-fill'),
    scoreAfter: $('score-after'),
    scoreAfterFill: $('score-after-fill'),
    replyView: $('reply-highlight-view'),
    resolvedList: $('resolved-list'),
    openList: $('open-list'),
    newList: $('newscope-list'),
    resolvedCount: $('resolved-count'),
    openCount: $('open-count'),
    newCount: $('new-count'),
    useUpdatedBriefBtn: $('use-updated-brief-btn'),
    copyUpdatedBriefBtn: $('copy-updated-brief-btn'),
    // composer
    clientName: $('client-name'),
    senderName: $('sender-name'),
    replyMode: $('reply-mode'),
    replyLength: $('reply-length'),
    composerOutput: $('composer-output'),
    composerStale: $('composer-stale-note'),
    refreshReplyBtn: $('refresh-reply-btn'),
    copyReplyBtn: $('copy-reply-btn')
  };

  const state = {
    analysis: null,
    diff: null,
    manualResolved: new Set(),
    checklistOverride: null,
    activeFilter: 'ALL',
    selectedItemId: null
  };

  // True once the user has typed in a generated text, so we never overwrite their edits silently.
  let briefEdited = false;
  let composerEdited = false;

  let toastTimer = null;
  let debounceTimer = null;
  let replyDebounceTimer = null;

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- helpers ----------
  function showToast(message) {
    el.toast.textContent = message;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.textContent = '';
    }, 2800);
  }

  function clearNode(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function emptyMessage(container, text, tag) {
    clearNode(container);
    container.appendChild(makeEl(tag || 'p', 'muted empty-state', text));
  }

  async function copyText(text, label) {
    if (!text || !text.trim()) {
      showToast(`Nothing to copy for ${label}.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label} to clipboard.`);
      return;
    } catch (_err) {
      // Fall through to the older copy method (needed on file:// pages).
    }
    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(helper);
      showToast(ok ? `Copied ${label} to clipboard.` : `Clipboard blocked — select and copy ${label} manually.`);
    } catch (_err2) {
      showToast(`Clipboard blocked — select and copy ${label} manually.`);
    }
  }

  function currentPackId() {
    return el.packSelect.value || 'auto';
  }

  function effectiveChecklist() {
    if (state.checklistOverride) return state.checklistOverride;
    return state.analysis ? state.analysis.checklistItems : [];
  }

  // ---------- source / reply highlighting ----------
  // Splits the text at every match boundary so overlapping spans
  // (for example "modern" inside "build a modern website") render cleanly.
  function renderHighlightedText(container, raw, spanItems, activeId, emptyText, onSelect) {
    clearNode(container);

    if (!raw || !raw.trim()) {
      container.appendChild(makeEl('span', 'muted', emptyText));
      return;
    }
    if (spanItems.length === 0) {
      container.textContent = raw;
      return;
    }

    const boundaries = new Set([0, raw.length]);
    for (const item of spanItems) {
      boundaries.add(item.startIndex);
      boundaries.add(item.endIndex);
    }
    const sorted = Array.from(boundaries).sort((a, b) => a - b);

    for (let i = 0; i < sorted.length - 1; i++) {
      const start = sorted[i];
      const end = sorted[i + 1];
      if (start >= end) continue;

      const segmentText = raw.slice(start, end);
      const covering = spanItems.filter((item) => item.startIndex <= start && item.endIndex >= end);

      if (covering.length === 0) {
        container.appendChild(document.createTextNode(segmentText));
        continue;
      }

      const mark = document.createElement('mark');
      const hasUnclear = covering.some((item) => item.status === 'UNCLEAR');
      mark.className = hasUnclear ? 'hl-unclear' : 'hl-confirmed';
      if (activeId && covering.some((item) => item.id === activeId)) mark.classList.add('hl-active');
      mark.textContent = segmentText;
      mark.title = covering.map((c) => `${c.status}: ${c.label}`).join(' | ');
      if (onSelect) {
        const ordered = covering.slice().sort((a, b) => {
          const lenDiff = (a.endIndex - a.startIndex) - (b.endIndex - b.startIndex);
          if (lenDiff !== 0) return lenDiff;
          if (a.status !== b.status) return a.status === 'UNCLEAR' ? -1 : 1;
          return 0;
        });
        const activate = () => {
          const idx = ordered.findIndex((item) => item.id === activeId);
          const nextId = idx === -1 ? ordered[0].id : idx + 1 < ordered.length ? ordered[idx + 1].id : null;
          onSelect(nextId);
        };
        mark.classList.add('hl-interactive');
        mark.tabIndex = 0;
        mark.setAttribute('role', 'button');
        mark.addEventListener('click', activate);
        mark.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });
      }
      container.appendChild(mark);
    }

    const activeMark = container.querySelector('.hl-active');
    if (activeMark) {
      activeMark.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function setActiveFilter(filterValue) {
    state.activeFilter = filterValue;
    for (const btn of el.filterTabs) {
      const isActive = btn.dataset.filter === filterValue;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
  }

  function selectSourceItem(nextId) {
    state.selectedItemId = nextId;
    if (nextId && state.analysis) {
      const chosen = [...state.analysis.confirmed, ...state.analysis.unclear].find((item) => item.id === nextId);
      if (chosen && state.activeFilter !== 'ALL' && state.activeFilter !== chosen.status) {
        setActiveFilter('ALL');
      }
    }
    renderHighlightedSource(state.analysis);
    renderReviewCards(state.analysis);
    const activeCard = el.reviewList.querySelector('.review-card.selected');
    if (activeCard) {
      activeCard.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  function renderHighlightedSource(analysis) {
    const spans = analysis ? [...analysis.confirmed, ...analysis.unclear] : [];
    renderHighlightedText(
      el.sourceView,
      analysis ? analysis.rawText : '',
      spans,
      state.selectedItemId,
      'Paste a client message above to inspect exact source quotes here.',
      selectSourceItem
    );
  }

  // ---------- review cards ----------
  function renderReviewCards(analysis) {
    clearNode(el.reviewList);

    if (!analysis || !analysis.rawText.trim()) {
      emptyMessage(el.reviewList, 'Review items will appear here as Confirmed, Unclear, or Missing.');
      return;
    }

    const allItems = [...analysis.confirmed, ...analysis.unclear, ...analysis.missing];
    const filtered =
      state.activeFilter === 'ALL' ? allItems : allItems.filter((item) => item.status === state.activeFilter);

    if (filtered.length === 0) {
      emptyMessage(el.reviewList, `No ${state.activeFilter.toLowerCase()} items found for this request.`);
      return;
    }

    for (const item of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `review-card ${item.status.toLowerCase()}`;
      if (state.selectedItemId === item.id) card.classList.add('selected');

      const top = makeEl('div', 'card-top');
      top.appendChild(makeEl('span', 'card-area', `${item.areaName} — ${item.label}`));
      top.appendChild(makeEl('span', `pill ${item.status.toLowerCase()}`, item.status));
      card.appendChild(top);

      if (item.quote !== null) card.appendChild(makeEl('div', 'card-quote', `Quote: "${item.quote}"`));
      if (item.question) card.appendChild(makeEl('p', 'card-detail', `Ask: ${item.question}`));

      if (item.startIndex !== null) {
        card.addEventListener('click', () => {
          state.selectedItemId = state.selectedItemId === item.id ? null : item.id;
          renderHighlightedSource(state.analysis);
          renderReviewCards(state.analysis);
        });
      } else {
        card.disabled = true;
      }

      el.reviewList.appendChild(card);
    }
  }

  // ---------- readiness ----------
  function bandClass(score) {
    if (score >= 90) return 'band-ready';
    if (score >= 70) return 'band-near';
    if (score >= 40) return 'band-needs';
    return 'band-not';
  }

  function setMeter(fillEl, score) {
    fillEl.style.width = `${score}%`;
    fillEl.className = `meter-fill ${bandClass(score)}`;
  }

  const CHIP_TEXT = {
    Confirmed: 'Ready',
    'Confirmed, some wording unclear': 'Check wording',
    'Only unclear wording': 'Unclear',
    Missing: 'Missing'
  };
  const CHIP_CLASS = {
    Confirmed: 'chip-ready',
    'Confirmed, some wording unclear': 'chip-check',
    'Only unclear wording': 'chip-unclear',
    Missing: 'chip-missing'
  };

  function renderReadiness(analysis) {
    clearNode(el.readinessChips);
    const r = Reply.readinessFromAnalysis(analysis);
    if (!r) {
      el.readinessScore.textContent = '—';
      el.readinessLabel.textContent = 'Paste a request';
      el.readinessMeter.setAttribute('aria-valuenow', '0');
      setMeter(el.readinessFill, 0);
      return;
    }
    el.readinessScore.textContent = `${r.score} / 100`;
    el.readinessLabel.textContent = r.label;
    el.readinessLabel.className = `readiness-label ${bandClass(r.score)}-text`;
    el.readinessMeter.setAttribute('aria-valuenow', String(r.score));
    setMeter(el.readinessFill, r.score);
    for (const row of r.breakdown) {
      const chip = makeEl('li', `chip ${CHIP_CLASS[row.state]}`);
      chip.appendChild(makeEl('span', 'chip-name', row.name));
      chip.appendChild(makeEl('span', 'chip-state', CHIP_TEXT[row.state]));
      chip.title = `${row.name}: ${row.state} (${row.points} of ${row.weight} points)`;
      el.readinessChips.appendChild(chip);
    }
  }

  // ---------- brief, checklist, questions ----------
  function renderBriefAndChecklist(analysis, writeBrief) {
    clearNode(el.checklist);

    if (!analysis || !analysis.rawText.trim()) {
      if (writeBrief) el.briefEditor.value = '';
      el.checklist.appendChild(makeEl('li', 'muted', 'No confirmed items yet.'));
      return;
    }

    if (writeBrief || !el.briefEditor.value.trim()) el.briefEditor.value = analysis.briefText;

    const items = effectiveChecklist();
    if (items.length === 0) {
      el.checklist.appendChild(makeEl('li', 'muted', 'No confirmed requirements extracted yet — ask client questions first.'));
      return;
    }

    for (const item of items) {
      const li = document.createElement('li');
      if (item.tbc) li.classList.add('tbc');
      li.appendChild(makeEl('strong', null, `${item.areaName}: `));
      li.appendChild(document.createTextNode(item.label));
      el.checklist.appendChild(li);
    }
  }

  function renderQuestions(analysis) {
    clearNode(el.questionsList);

    if (!analysis || !analysis.rawText.trim() || analysis.questions.length === 0) {
      el.questionsList.appendChild(makeEl('li', 'muted', 'Clarifying questions for Unclear and Missing items will be ranked here.'));
      return;
    }

    for (const q of analysis.questions) {
      const li = document.createElement('li');
      li.appendChild(makeEl('span', 'q-meta', `[${q.status} · ${q.areaName}]`));
      li.appendChild(document.createTextNode(q.question));
      el.questionsList.appendChild(li);
    }
  }

  // ---------- client reply check ----------
  function renderDiff() {
    const diff = state.diff;
    if (!diff) {
      el.replyResults.hidden = true;
      return;
    }
    el.replyResults.hidden = false;

    el.scoreBefore.textContent = `${diff.scoreBefore.score} / 100 (${diff.scoreBefore.label})`;
    el.scoreAfter.textContent = `${diff.scoreAfter.score} / 100 (${diff.scoreAfter.label})`;
    setMeter(el.scoreBeforeFill, diff.scoreBefore.score);
    setMeter(el.scoreAfterFill, diff.scoreAfter.score);

    renderHighlightedText(
      el.replyView,
      diff.rep.rawText,
      [...diff.rep.confirmed, ...diff.rep.unclear],
      null,
      'Paste the client reply above.'
    );

    // Resolved
    clearNode(el.resolvedList);
    for (const r of diff.resolved) {
      const li = makeEl('li', 'diff-item');
      li.appendChild(makeEl('strong', null, r.areaName));
      if (r.quotes.length) li.appendChild(makeEl('div', 'diff-quote', r.quotes.map((q) => `"${q}"`).join('; ')));
      li.appendChild(makeEl('div', 'diff-note', r.note));
      if (r.kind === 'manual') {
        const btn = makeEl('button', 'btn btn-ghost btn-small', 'Reopen');
        btn.type = 'button';
        btn.addEventListener('click', () => {
          state.manualResolved.delete(r.sourceId);
          runCompare();
        });
        li.appendChild(btn);
      }
      el.resolvedList.appendChild(li);
    }
    if (diff.resolved.length === 0) el.resolvedList.appendChild(makeEl('li', 'muted', 'Nothing resolved yet.'));

    // Still open
    clearNode(el.openList);
    for (const o of diff.stillOpen) {
      const li = makeEl('li', 'diff-item');
      li.appendChild(makeEl('strong', null, `${o.areaName} — ${o.label}`));
      if (o.quote) li.appendChild(makeEl('div', 'diff-quote', `"${o.quote}"`));
      if (o.question) li.appendChild(makeEl('div', 'diff-note', `Ask: ${o.question}`));
      if (o.hint) li.appendChild(makeEl('div', 'diff-hint', o.hint));
      if (o.canMark) {
        const label = makeEl('label', 'mark-label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.addEventListener('change', () => {
          if (box.checked) state.manualResolved.add(o.id);
          runCompare();
        });
        label.appendChild(box);
        label.appendChild(document.createTextNode(' Mark as settled'));
        li.appendChild(label);
      }
      el.openList.appendChild(li);
    }
    if (diff.stillOpen.length === 0) el.openList.appendChild(makeEl('li', 'muted', 'Nothing left open.'));

    // New or changed
    clearNode(el.newList);
    for (const n of diff.newScope) {
      const li = makeEl('li', 'diff-item');
      li.appendChild(makeEl('strong', null, `${n.areaName} — ${n.label}`));
      li.appendChild(makeEl('div', 'diff-quote', `"${n.quote}"`));
      li.appendChild(makeEl('div', 'diff-note', n.compare ? `The original request said: ${n.compare}` : 'The original request did not mention this.'));
      el.newList.appendChild(li);
    }
    if (diff.newScope.length === 0) el.newList.appendChild(makeEl('li', 'muted', 'No new or changed requirements.'));

    el.resolvedCount.textContent = String(diff.resolved.length);
    el.openCount.textContent = String(diff.stillOpen.length);
    el.newCount.textContent = String(diff.newScope.length);
  }

  function runCompare(announce) {
    if (replyDebounceTimer) {
      clearTimeout(replyDebounceTimer);
      replyDebounceTimer = null;
    }
    const replyText = el.replyInput.value;
    const original = el.input.value;
    const hadDiff = !!state.diff;

    if (!replyText.trim()) {
      state.diff = null;
      state.manualResolved.clear();
      el.replySummary.textContent = 'Waiting for a reply';
      renderDiff();
      syncComposerMode(hadDiff);
      renderComposer(false);
      if (announce) showToast('Paste the client reply first.');
      return;
    }
    if (!original.trim()) {
      state.diff = null;
      el.replySummary.textContent = 'Paste the original request first';
      renderDiff();
      syncComposerMode(hadDiff);
      renderComposer(false);
      if (announce) showToast('Paste the original request first.');
      return;
    }

    const packId = state.analysis ? state.analysis.pack.id : currentPackId();
    state.diff = Reply.compareReply(original, replyText, {
      pack: packId,
      manualResolved: state.manualResolved
    });
    const d = state.diff;
    el.replySummary.textContent = `${d.resolved.length} resolved · ${d.stillOpen.length} still open · ${d.newScope.length} new or changed`;
    renderDiff();
    syncComposerMode(hadDiff);
    renderComposer(false);
    if (announce) showToast('Compared the reply with the original request.');
  }

  // ---------- composer ----------
  function syncComposerMode(hadDiff) {
    const followOption = Array.from(el.replyMode.options).find((o) => o.value === 'followup');
    followOption.disabled = !state.diff;
    if (!state.diff && el.replyMode.value === 'followup') el.replyMode.value = 'first';
    if (state.diff && !hadDiff && !composerEdited) el.replyMode.value = 'followup';
  }

  function renderComposer(force) {
    const analysis = state.analysis;
    if (!analysis || !analysis.rawText.trim()) {
      if (force || !composerEdited) {
        el.composerOutput.value = '';
        composerEdited = false;
        el.composerStale.hidden = true;
      } else {
        el.composerStale.hidden = !el.composerOutput.value.trim();
      }
      return;
    }
    const text = Reply.composeReply({
      analysis,
      diff: state.diff,
      mode: el.replyMode.value,
      length: el.replyLength.value,
      clientName: el.clientName.value,
      senderName: el.senderName.value
    });
    if (force || !composerEdited) {
      el.composerOutput.value = text;
      composerEdited = false;
      el.composerStale.hidden = true;
    } else {
      el.composerStale.hidden = el.composerOutput.value === text;
    }
  }

  // ---------- main analysis ----------
  function renderPackLabel(analysis) {
    if (!analysis || !analysis.rawText.trim()) {
      el.packLabel.textContent = '';
      return;
    }
    el.packLabel.textContent =
      currentPackId() === 'auto' ? `Detected: ${analysis.pack.name}` : `Using the ${analysis.pack.name} rules`;
  }

  function runAnalysis(refreshBrief = true) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const raw = el.input.value;
    const analysis = Rules.analyzeRequest(raw, { pack: currentPackId() });
    state.analysis = analysis;
    state.selectedItemId = null;

    el.countConfirmed.textContent = `${analysis.confirmed.length} Confirmed`;
    el.countUnclear.textContent = `${analysis.unclear.length} Unclear`;
    el.countMissing.textContent = `${analysis.missing.length} Missing`;

    el.integrityBadge.textContent = analysis.verificationPassed
      ? 'Quotes are taken directly from your text'
      : 'Quote check: mismatch detected, review the original text';

    renderPackLabel(analysis);
    renderReadiness(analysis);
    renderHighlightedSource(analysis);
    renderReviewCards(analysis);

    // Refresh the brief unless the user edited it; if they did, warn that it is out of date.
    const writeBrief = refreshBrief || !briefEdited;
    if (writeBrief) {
      briefEdited = false;
      state.checklistOverride = null;
    }
    renderBriefAndChecklist(analysis, writeBrief);
    el.staleNote.hidden = writeBrief || !analysis.rawText.trim();
    renderQuestions(analysis);

    if (el.replyInput.value.trim()) {
      runCompare(false);
    } else {
      renderComposer(false);
    }
  }

  // ---------- Markdown export ----------
  function buildMarkdownNow() {
    const analysis = state.analysis;
    if (!analysis || !analysis.rawText.trim()) return '';
    const d = state.diff;
    return Reply.buildMarkdown({
      packName: analysis.pack.name,
      date: new Date().toISOString().slice(0, 10),
      areas: analysis.areas,
      confirmed: d ? d.mergedConfirmed : analysis.confirmed,
      unclear: d ? d.mergedUnclear : analysis.unclear,
      questions: d ? d.questions : analysis.questions,
      originalText: analysis.rawText,
      replyText: d ? el.replyInput.value : '',
      newScope: d ? d.newScope : [],
      readiness: d ? d.scoreAfter : Reply.readinessFromAnalysis(analysis),
      editedBrief: briefEdited ? el.briefEditor.value : null
    });
  }

  function downloadMarkdown() {
    const md = buildMarkdownNow();
    if (!md) {
      showToast('Paste a client request first.');
      return;
    }
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `briefready-kickoff-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Downloaded the Markdown kickoff brief.');
  }

  // ---------- event listeners ----------
  for (const opt of Rules.PACK_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.id;
    o.textContent = opt.name;
    el.packSelect.appendChild(o);
  }

  el.analyzeBtn.addEventListener('click', () => runAnalysis(true));

  el.input.addEventListener('input', () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => runAnalysis(false), 180);
  });

  el.packSelect.addEventListener('change', () => runAnalysis(false));

  el.loadEmailBtn.addEventListener('click', () => {
    el.input.value = SAMPLE_REALISTIC_EMAIL;
    runAnalysis();
    showToast('Loaded realistic client email example.');
  });

  el.loadShortBtn.addEventListener('click', () => {
    el.input.value = SAMPLE_SHORT;
    runAnalysis();
    showToast('Loaded short example.');
  });

  el.clearBtn.addEventListener('click', () => {
    el.input.value = '';
    runAnalysis();
    showToast('Cleared request (nothing saved).');
  });

  for (const tab of el.filterTabs) {
    tab.addEventListener('click', () => {
      setActiveFilter(tab.dataset.filter);
      renderReviewCards(state.analysis);
    });
  }

  el.briefEditor.addEventListener('input', () => {
    briefEdited = true;
  });

  el.copyBriefBtn.addEventListener('click', () => copyText(el.briefEditor.value, 'brief'));

  el.copyChecklistBtn.addEventListener('click', () => {
    const items = effectiveChecklist();
    if (items.length === 0) {
      showToast('No checklist items to copy.');
      return;
    }
    copyText(items.map((item) => `[ ] ${item.areaName}: ${item.label}`).join('\n'), 'checklist');
  });

  el.copyQuestionsBtn.addEventListener('click', () => {
    if (!state.analysis || state.analysis.questions.length === 0) {
      showToast('No questions to copy.');
      return;
    }
    const text = state.analysis.questions.map((q, idx) => `${idx + 1}. (${q.areaName}) ${q.question}`).join('\n');
    copyText(text, 'prioritized questions');
  });

  el.copyMdBtn.addEventListener('click', () => {
    const md = buildMarkdownNow();
    if (!md) {
      showToast('Paste a client request first.');
      return;
    }
    copyText(md, 'Markdown');
  });

  el.downloadMdBtn.addEventListener('click', downloadMarkdown);

  // Reply check
  el.compareBtn.addEventListener('click', () => runCompare(true));

  el.replyInput.addEventListener('input', () => {
    if (replyDebounceTimer) clearTimeout(replyDebounceTimer);
    replyDebounceTimer = setTimeout(() => runCompare(false), 250);
  });

  el.loadReplyBtn.addEventListener('click', () => {
    if (!el.input.value.trim()) {
      el.input.value = SAMPLE_REALISTIC_EMAIL;
      runAnalysis();
    } else if (debounceTimer) {
      runAnalysis(false);
    }
    el.replyInput.value = SAMPLE_REPLY;
    state.manualResolved.clear();
    runCompare(false);
    showToast('Loaded a sample client reply.');
  });

  el.clearReplyBtn.addEventListener('click', () => {
    el.replyInput.value = '';
    state.manualResolved.clear();
    runCompare(false);
    showToast('Cleared reply.');
  });

  el.useUpdatedBriefBtn.addEventListener('click', () => {
    if (!state.diff) {
      showToast('Compare a client reply first.');
      return;
    }
    if (briefEdited && !window.confirm('Replace your edited brief with the updated brief?')) return;
    el.briefEditor.value = state.diff.updatedBriefText;
    state.checklistOverride = state.diff.updatedChecklist;
    briefEdited = false;
    el.staleNote.hidden = true;
    renderBriefAndChecklist(state.analysis, false);
    showToast('Brief updated with the client reply.');
  });

  el.copyUpdatedBriefBtn.addEventListener('click', () => {
    if (!state.diff) {
      showToast('Compare a client reply first.');
      return;
    }
    copyText(state.diff.updatedBriefText, 'updated brief');
  });

  // Composer
  for (const control of [el.clientName, el.senderName, el.replyMode, el.replyLength]) {
    control.addEventListener('input', () => renderComposer(false));
    control.addEventListener('change', () => renderComposer(false));
  }

  el.composerOutput.addEventListener('input', () => {
    composerEdited = true;
  });

  el.refreshReplyBtn.addEventListener('click', () => {
    if (!state.analysis || !state.analysis.rawText.trim()) {
      renderComposer(true);
      showToast('Paste a client request first.');
      return;
    }
    renderComposer(true);
    showToast('Draft refreshed.');
  });

  el.copyReplyBtn.addEventListener('click', () => copyText(el.composerOutput.value, 'reply'));

  // Load realistic email on initial open so the user immediately sees it working
  el.input.value = SAMPLE_REALISTIC_EMAIL;
  runAnalysis();
})();
