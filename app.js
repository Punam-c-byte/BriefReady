(function () {
  'use strict';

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

  const el = {
    input: document.getElementById('request-input'),
    analyzeBtn: document.getElementById('analyze-btn'),
    loadEmailBtn: document.getElementById('load-email-btn'),
    loadShortBtn: document.getElementById('load-short-btn'),
    clearBtn: document.getElementById('clear-btn'),
    integrityBadge: document.getElementById('quote-integrity-badge'),
    sourceView: document.getElementById('source-highlight-view'),
    countConfirmed: document.getElementById('count-confirmed'),
    countUnclear: document.getElementById('count-unclear'),
    countMissing: document.getElementById('count-missing'),
    filterTabs: Array.from(document.querySelectorAll('.tab-btn')),
    reviewList: document.getElementById('review-items-list'),
    briefEditor: document.getElementById('brief-editor'),
    checklist: document.getElementById('confirmed-checklist'),
    questionsList: document.getElementById('questions-list'),
    copyBriefBtn: document.getElementById('copy-brief-btn'),
    copyChecklistBtn: document.getElementById('copy-checklist-btn'),
    copyQuestionsBtn: document.getElementById('copy-questions-btn'),
    toast: document.getElementById('toast')
  };

  let state = {
    analysis: null,
    activeFilter: 'ALL',
    selectedItemId: null
  };

  let toastTimer = null;
  let debounceTimer = null;

  function showToast(message) {
    el.toast.textContent = message;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.textContent = '';
    }, 2600);
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function renderHighlightedSource(analysis) {
    clearNode(el.sourceView);

    if (!analysis || !analysis.rawText.trim()) {
      const span = document.createElement('span');
      span.className = 'muted';
      span.textContent = 'Paste a client message above to inspect exact source quotes here.';
      el.sourceView.appendChild(span);
      return;
    }

    const raw = analysis.rawText;
    const spanItems = [...analysis.confirmed, ...analysis.unclear];

    if (spanItems.length === 0) {
      el.sourceView.textContent = raw;
      return;
    }

    // Split text at every match boundary so overlapping spans (e.g., "modern" inside "modern website") render cleanly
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
        el.sourceView.appendChild(document.createTextNode(segmentText));
        continue;
      }

      const mark = document.createElement('mark');
      const hasUnclear = covering.some((item) => item.status === 'UNCLEAR');
      const isActive = covering.some((item) => item.id === state.selectedItemId);

      mark.className = hasUnclear ? 'hl-unclear' : 'hl-confirmed';
      if (isActive) {
        mark.classList.add('hl-active');
      }
      mark.textContent = segmentText;
      mark.title = covering.map((c) => `${c.status}: ${c.label}`).join(' | ');
      el.sourceView.appendChild(mark);
    }

    const activeMark = el.sourceView.querySelector('.hl-active');
    if (activeMark) {
      activeMark.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function renderReviewCards(analysis) {
    clearNode(el.reviewList);

    if (!analysis || !analysis.rawText.trim()) {
      const p = document.createElement('p');
      p.className = 'muted empty-state';
      p.textContent = 'Review items will appear here as Confirmed, Unclear, or Missing.';
      el.reviewList.appendChild(p);
      return;
    }

    const allItems = [...analysis.confirmed, ...analysis.unclear, ...analysis.missing];
    const filtered =
      state.activeFilter === 'ALL'
        ? allItems
        : allItems.filter((item) => item.status === state.activeFilter);

    if (filtered.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted empty-state';
      p.textContent = `No ${state.activeFilter.toLowerCase()} items found for this request.`;
      el.reviewList.appendChild(p);
      return;
    }

    for (const item of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `review-card ${item.status.toLowerCase()}`;
      if (state.selectedItemId === item.id) {
        card.classList.add('selected');
      }

      const top = document.createElement('div');
      top.className = 'card-top';

      const area = document.createElement('span');
      area.className = 'card-area';
      area.textContent = `${item.areaName} — ${item.label}`;

      const badge = document.createElement('span');
      badge.className = `pill ${item.status.toLowerCase()}`;
      badge.textContent = item.status;

      top.appendChild(area);
      top.appendChild(badge);
      card.appendChild(top);

      if (item.quote !== null) {
        const quoteEl = document.createElement('div');
        quoteEl.className = 'card-quote';
        quoteEl.textContent = `Quote: "${item.quote}"`;
        card.appendChild(quoteEl);
      }

      if (item.question) {
        const qEl = document.createElement('p');
        qEl.className = 'card-detail';
        qEl.textContent = `Ask: ${item.question}`;
        card.appendChild(qEl);
      }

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

  function renderBriefAndChecklist(analysis, refreshBrief = true) {
    clearNode(el.checklist);

    if (!analysis || !analysis.rawText.trim()) {
      if (refreshBrief) el.briefEditor.value = '';
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'No confirmed items yet.';
      el.checklist.appendChild(li);
      return;
    }

    if (refreshBrief || !el.briefEditor.value.trim()) el.briefEditor.value = analysis.briefText;

    if (analysis.checklistItems.length === 0) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'No confirmed requirements extracted yet — ask client questions first.';
      el.checklist.appendChild(li);
      return;
    }

    for (const item of analysis.checklistItems) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = `${item.areaName}: `;
      li.appendChild(strong);
      li.appendChild(document.createTextNode(item.label));
      el.checklist.appendChild(li);
    }
  }

  function renderQuestions(analysis) {
    clearNode(el.questionsList);

    if (!analysis || !analysis.rawText.trim() || analysis.questions.length === 0) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'Clarifying questions for Unclear and Missing items will be ranked here.';
      el.questionsList.appendChild(li);
      return;
    }

    for (const q of analysis.questions) {
      const li = document.createElement('li');
      const meta = document.createElement('span');
      meta.className = 'q-meta';
      meta.textContent = `[${q.status} · ${q.areaName}]`;
      li.appendChild(meta);
      li.appendChild(document.createTextNode(q.question));
      el.questionsList.appendChild(li);
    }
  }

  function runAnalysis(refreshBrief = true) {
    const raw = el.input.value;
    const analysis = window.BriefReadyRules.analyzeRequest(raw);
    state.analysis = analysis;
    state.selectedItemId = null;

    el.countConfirmed.textContent = `${analysis.confirmed.length} Confirmed`;
    el.countUnclear.textContent = `${analysis.unclear.length} Unclear`;
    el.countMissing.textContent = `${analysis.missing.length} Missing`;

    el.integrityBadge.textContent = analysis.verificationPassed
      ? 'Quotes are taken directly from your text'
      : 'Quote check: mismatch detected, review the original text';

    renderHighlightedSource(analysis);
    renderReviewCards(analysis);
    renderBriefAndChecklist(analysis, refreshBrief);
    renderQuestions(analysis);
  }

  async function copyText(text, label) {
    if (!text.trim()) {
      showToast(`Nothing to copy for ${label}.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label} to clipboard.`);
    } catch (_err) {
      showToast(`Clipboard blocked — select and copy ${label} manually.`);
    }
  }

  // Event listeners
  el.analyzeBtn.addEventListener('click', () => runAnalysis(true));

  el.input.addEventListener('input', () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => runAnalysis(false), 180);
  });

  el.loadEmailBtn.addEventListener('click', () => {
    el.input.value = SAMPLE_REALISTIC_EMAIL;
    runAnalysis();
    showToast('Loaded realistic client email example.');
  });

  el.loadShortBtn.addEventListener('click', () => {
    el.input.value = SAMPLE_SHORT;
    runAnalysis();
    showToast('Loaded Slide 2 example.');
  });

  el.clearBtn.addEventListener('click', () => {
    el.input.value = '';
    runAnalysis();
    showToast('Cleared request (nothing saved).');
  });

  for (const tab of el.filterTabs) {
    tab.addEventListener('click', () => {
      state.activeFilter = tab.dataset.filter;
      for (const btn of el.filterTabs) {
        const isActive = btn === tab;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      }
      renderReviewCards(state.analysis);
    });
  }

  el.copyBriefBtn.addEventListener('click', () => {
    copyText(el.briefEditor.value, 'brief');
  });

  el.copyChecklistBtn.addEventListener('click', () => {
    if (!state.analysis || state.analysis.checklistItems.length === 0) {
      showToast('No confirmed checklist items to copy.');
      return;
    }
    const text = state.analysis.checklistItems
      .map((item) => `[ ] ${item.areaName}: ${item.label}`)
      .join('\n');
    copyText(text, 'checklist');
  });

  el.copyQuestionsBtn.addEventListener('click', () => {
    if (!state.analysis || state.analysis.questions.length === 0) {
      showToast('No questions to copy.');
      return;
    }
    const text = state.analysis.questions
      .map((q, idx) => `${idx + 1}. (${q.areaName}) ${q.question}`)
      .join('\n');
    copyText(text, 'prioritized questions');
  });

  // Load realistic email on initial open so the user immediately sees it working
  el.input.value = SAMPLE_REALISTIC_EMAIL;
  runAnalysis();
})();
