/**
 * BriefReady Round 3 module: client reply check (diff), scope readiness score,
 * reply composer and Markdown export. Plain functions, no server, no AI.
 * Principle kept from the rule engine: nothing is invented. Every quote comes
 * from the client's own text and unresolved items stay "To be confirmed".
 */
(function (global) {
  'use strict';

  // ---------- Scope readiness score ----------
  // Each decision area has a weight. An area earns full weight when it is Confirmed and
  // has no unclear wording, 70% when Confirmed but some wording is still unclear, and 0 otherwise.
  const UNCLEAR_CREDIT = 0.7;
  const READINESS_BANDS = [
    { min: 90, label: 'Ready to scope' },
    { min: 70, label: 'Nearly ready' },
    { min: 40, label: 'Needs answers' },
    { min: 0, label: 'Not ready' }
  ];

  function bandFor(score) {
    return READINESS_BANDS.find((b) => score >= b.min).label;
  }

  function computeReadiness(areas, confirmedItems, unclearItems) {
    let earned = 0;
    let total = 0;
    const breakdown = [];
    for (const area of areas) {
      const weight = area.weight || 0;
      const hasConfirmed = confirmedItems.some((c) => c.area === area.id);
      const hasUnclear = unclearItems.some((u) => u.area === area.id);
      let credit = 0;
      let state = 'Missing';
      if (hasConfirmed && !hasUnclear) {
        credit = 1;
        state = 'Confirmed';
      } else if (hasConfirmed && hasUnclear) {
        credit = UNCLEAR_CREDIT;
        state = 'Confirmed, some wording unclear';
      } else if (hasUnclear) {
        state = 'Only unclear wording';
      }
      total += weight;
      earned += weight * credit;
      breakdown.push({
        areaId: area.id,
        name: area.name,
        weight,
        credit,
        points: Math.round(weight * credit * 10) / 10,
        state
      });
    }
    const score = total ? Math.round((earned / total) * 100) : 0;
    return { score, label: bandFor(score), breakdown };
  }

  function readinessFromAnalysis(analysis) {
    if (!analysis || !analysis.rawText || !analysis.rawText.trim()) return null;
    return computeReadiness(analysis.areas, analysis.confirmed, analysis.unclear);
  }

  // ---------- Client reply and diff mode ----------
  function normQuote(q) {
    return String(q).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  // "20 May" and "May 20th" give the same key; null if the quote is not a simple day + month.
  function dateKey(q) {
    const t = String(q).toLowerCase();
    const m = MONTHS.findIndex((x) => new RegExp(`\\b${x}[a-z]*\\b`).test(t));
    const d = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
    return m >= 0 && d ? `${m}-${parseInt(d[1], 10)}` : null;
  }

  function quoteList(items) {
    return items.map((c) => `"${c.quote}"`).join('; ');
  }

  /**
   * Re-checks a client's reply against the original request.
   * Resolved: an area that had no confirmed answer and now has one in the reply.
   * Still open: missing areas with no answer, unclear wording nobody has settled,
   *   and new unclear wording in the reply.
   * New or changed: confirmed items in the reply for areas the request had already confirmed.
   * options.manualResolved: ids of open items the user marked as settled.
   */
  function compareReply(originalText, replyText, options) {
    const opts = options || {};
    const manual = opts.manualResolved instanceof Set ? opts.manualResolved : new Set(opts.manualResolved || []);
    const R = global.BriefReadyRules;
    const orig = R.analyzeRequest(originalText, { pack: opts.pack });
    const rep = R.analyzeRequest(replyText, { pack: orig.pack.id });
    const areas = orig.areas;

    const origConfirmedIn = (areaId) => orig.confirmed.filter((c) => c.area === areaId);
    const repConfirmedIn = (areaId) => rep.confirmed.filter((c) => c.area === areaId);
    const repUnclearIn = (areaId) => rep.unclear.filter((u) => u.area === areaId);

    const resolved = [];
    const openAll = [];

    for (const area of areas) {
      if (origConfirmedIn(area.id).length > 0) continue;
      const answers = repConfirmedIn(area.id);
      if (answers.length > 0) {
        resolved.push({
          id: `res-${area.id}`,
          kind: 'answered',
          areaId: area.id,
          areaName: area.name,
          quotes: answers.map((c) => c.quote),
          note: 'Answered in the reply'
        });
      } else {
        const vague = repUnclearIn(area.id);
        openAll.push({
          id: `open-missing-${area.id}`,
          kind: 'missing',
          areaId: area.id,
          areaName: area.name,
          label: `${area.name} still not stated`,
          quote: null,
          question: area.missingQuestion,
          priority: area.rankWeight,
          hint: vague.length ? `The reply is still vague: ${quoteList(vague)}` : '',
          canMark: false
        });
      }
    }

    for (const u of orig.unclear) {
      const mentions = repConfirmedIn(u.area);
      const vague = repUnclearIn(u.area);
      let hint = '';
      if (mentions.length) hint = `The reply mentions this area: ${quoteList(mentions)}. Check whether it answers the question.`;
      else if (vague.length) {
        const same = vague.some((v) => v.quote.toLowerCase() === u.quote.toLowerCase());
        hint = same ? 'The reply uses the same wording again.' : `The reply is still vague: ${quoteList(vague)}`;
      }
      openAll.push({
        id: `open-${u.id}`,
        kind: 'unclear',
        areaId: u.area,
        areaName: u.areaName,
        label: u.label,
        quote: u.quote,
        question: u.question,
        priority: u.priority,
        hint,
        canMark: true
      });
    }

    const origUnclearKeys = new Set(orig.unclear.map((u) => `${u.area}|${u.quote.toLowerCase()}`));
    for (const r of rep.unclear) {
      if (origUnclearKeys.has(`${r.area}|${r.quote.toLowerCase()}`)) continue; // already listed from the original
      openAll.push({
        id: `open-reply-${r.id}`,
        kind: 'reply-unclear',
        areaId: r.area,
        areaName: r.areaName,
        label: r.label,
        quote: r.quote,
        question: r.question,
        priority: r.priority,
        hint: 'This wording is in the reply.',
        canMark: true
      });
    }

    const stillOpen = [];
    for (const item of openAll) {
      if (manual.has(item.id)) {
        resolved.push({
          id: `res-manual-${item.id}`,
          kind: 'manual',
          sourceId: item.id,
          areaId: item.areaId,
          areaName: item.areaName,
          quotes: item.quote ? [item.quote] : [],
          note: 'Marked as settled by you'
        });
      } else {
        stillOpen.push(item);
      }
    }

    const newScope = [];
    const seenNew = new Set();
    for (const c of rep.confirmed) {
      const areaBefore = origConfirmedIn(c.area);
      if (areaBefore.length === 0) continue;
      if (orig.confirmed.some((o) => normQuote(o.quote) === normQuote(c.quote))) continue;
      const before = areaBefore.filter((o) => o.label === c.label);
      const dk = dateKey(c.quote);
      if (dk && before.some((o) => dateKey(o.quote) === dk)) continue; // same date written differently
      const key = `${c.area}:${normQuote(c.quote)}`;
      if (seenNew.has(key)) continue;
      seenNew.add(key);
      newScope.push({
        id: `new-${c.id}`,
        areaId: c.area,
        areaName: c.areaName,
        label: c.label,
        quote: c.quote,
        compare: before.length ? quoteList(before) : ''
      });
    }

    // Merged view used for the updated brief and the score after the reply.
    const mergedConfirmed = orig.confirmed
      .map((c) => ({ ...c, source: 'request' }))
      .concat(rep.confirmed.map((c) => ({ ...c, id: `r-${c.id}`, source: 'reply' })));
    const mergedUnclear = orig.unclear
      .filter((u) => !manual.has(`open-${u.id}`))
      .concat(
        rep.unclear.filter(
          (r) => !manual.has(`open-reply-${r.id}`) && !origUnclearKeys.has(`${r.area}|${r.quote.toLowerCase()}`)
        )
      );

    const questions = [];
    const seenQ = new Set();
    stillOpen
      .slice()
      .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.kind === 'missing' ? -1 : 1))
      .forEach((item) => {
        const key = `${item.areaId}:${item.question}`;
        if (seenQ.has(key) || !item.question) return;
        seenQ.add(key);
        questions.push({
          id: `fq-${item.id}`,
          area: item.areaId,
          areaName: item.areaName,
          quote: item.quote,
          question: item.question,
          status: item.kind === 'missing' ? 'MISSING' : 'UNCLEAR'
        });
      });

    const brief = R.buildBriefText({
      areas,
      confirmed: mergedConfirmed,
      unclear: mergedUnclear,
      questions,
      originalText: String(originalText).trim(),
      replyText,
      newScope,
      packName: orig.pack.name
    });

    return {
      orig,
      rep,
      pack: orig.pack,
      areas,
      resolved,
      stillOpen,
      newScope,
      questions,
      mergedConfirmed,
      mergedUnclear,
      scoreBefore: computeReadiness(areas, orig.confirmed, orig.unclear),
      scoreAfter: computeReadiness(areas, mergedConfirmed, mergedUnclear),
      updatedBriefText: brief.text,
      updatedChecklist: brief.checklistItems
    };
  }

  // ---------- Reply composer (fixed templates, quotes only) ----------
  function questionLine(q) {
    return q.quote
      ? `About "${q.quote}" (${q.areaName}): ${q.question}`
      : `(${q.areaName}) ${q.question}`;
  }

  /**
   * Writes a message to the client from fixed templates. Every quoted phrase is the
   * client's own wording. mode: 'first' or 'followup'. length: 'full' or 'short'.
   */
  function composeReply(opts) {
    const analysis = opts.analysis;
    if (!analysis || !analysis.rawText || !analysis.rawText.trim()) return '';
    const diff = opts.diff || null;
    const mode = opts.mode === 'followup' && diff ? 'followup' : 'first';
    const short = opts.length === 'short';
    const name = String(opts.clientName || '').trim();
    const sender = String(opts.senderName || '').trim();
    const greeting = name ? `Hi ${name},` : 'Hi,';
    const signoff = ['Thanks,'].concat(sender ? [sender] : []);
    const lines = [];

    if (mode === 'first') {
      const questions = analysis.questions;
      const confirmedByArea = analysis.areas
        .map((area) => ({ area, items: analysis.confirmed.filter((c) => c.area === area.id) }))
        .filter((g) => g.items.length > 0);

      lines.push('Subject: Your project request: a few questions before I start', '', greeting, '');
      if (short) {
        if (questions.length === 0) {
          lines.push('Thanks for the request. I have no open questions, so please reply "confirmed" if I have understood it correctly.');
        } else {
          const top = questions.slice(0, 3);
          lines.push(`Thanks for the request. I have ${top.length} quick question${top.length === 1 ? '' : 's'} before I can confirm the scope:`, '');
          top.forEach((q, i) => lines.push(`${i + 1}. ${questionLine(q)}`));
          if (questions.length > top.length) lines.push('', 'I can send the remaining questions once these are answered.');
        }
      } else {
        lines.push('Thanks for sending this over. Before I start, I want to be sure I have it right.', '');
        if (confirmedByArea.length > 0) {
          lines.push('What I have so far (your words):');
          for (const g of confirmedByArea) lines.push(`- ${g.area.name}: ${quoteList(g.items)}`);
          lines.push('');
        } else {
          lines.push('I could not pick out specific requirements yet, so I have a few questions.', '');
        }
        if (questions.length > 0) {
          lines.push('Please help me with these (most important first):');
          questions.forEach((q, i) => lines.push(`${i + 1}. ${questionLine(q)}`));
          lines.push('');
          lines.push('Once I have your answers I will confirm the scope and the timeline.');
        } else {
          lines.push('I have no open questions. Please reply "confirmed" if this is correct.');
        }
      }
    } else {
      const open = diff.questions;
      lines.push('Subject: Re: your project request: where we are', '', greeting, '');
      lines.push('Thanks for your reply. Here is where we are.', '');
      if (diff.resolved.length > 0) {
        lines.push('Settled by your reply:');
        for (const r of diff.resolved) {
          lines.push(r.quotes.length ? `- ${r.areaName}: ${r.quotes.map((q) => `"${q}"`).join('; ')}` : `- ${r.areaName}`);
        }
        lines.push('');
      }
      if (open.length > 0) {
        const shown = short ? open.slice(0, 3) : open;
        lines.push('Still open:');
        shown.forEach((q, i) => lines.push(`${i + 1}. ${questionLine(q)}`));
        if (short && open.length > shown.length) lines.push(`(${open.length - shown.length} more once these are answered.)`);
        lines.push('');
      }
      if (diff.newScope.length > 0) {
        lines.push('New or changed in your reply:');
        for (const n of diff.newScope) {
          lines.push(`- ${n.areaName}: "${n.quote}"${n.compare ? ` (the original request said: ${n.compare})` : " (not mentioned in the original request)"}`);
        }
        lines.push('');
        lines.push('I will confirm how these affect the scope, timeline and cost once the open points are settled.');
      } else if (open.length === 0) {
        lines.push('Nothing else is open from my side. If this all looks right, please reply "confirmed".');
      } else {
        lines.push('Once these are answered I will confirm the scope and the timeline.');
      }
    }

    lines.push('', ...signoff);
    return lines.join('\n').trim();
  }

  // ---------- Markdown export ----------
  function mdCell(text) {
    return String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  }

  function mdQuote(text) {
    return String(text).split('\n').map((l) => `> ${l}`).join('\n');
  }

  /**
   * Builds the kickoff brief as Markdown. Uses only confirmed wording; everything else
   * says "To be confirmed". If the user edited the brief text, that text is kept at the end.
   */
  function buildMarkdown(ctx) {
    const confirmed = ctx.confirmed;
    const unclear = ctx.unclear;
    const lines = [];
    lines.push(`# Project kickoff brief${ctx.packName ? `: ${ctx.packName}` : ''}`);
    lines.push('');
    lines.push(`_Generated by BriefReady${ctx.date ? ` on ${ctx.date}` : ''}. Built only from the client's own words. Anything unresolved says To be confirmed._`);
    lines.push('');
    if (ctx.readiness) {
      lines.push(`**Scope readiness:** ${ctx.readiness.score} / 100 (${ctx.readiness.label})`);
      lines.push('');
    }

    lines.push('## Project fields', '', '| Field | Status | Client\'s words |', '|---|---|---|');
    for (const area of ctx.areas) {
      const items = confirmed.filter((c) => c.area === area.id);
      if (items.length > 0) {
        const words = items.map((c) => `"${c.quote}"${c.source === 'reply' ? ' (reply)' : ''}`).join('; ');
        lines.push(`| ${mdCell(area.name)} | Confirmed | ${mdCell(words)} |`);
      } else {
        const au = unclear.filter((u) => u.area === area.id);
        const words = au.length ? `unclear wording: ${au.map((u) => `"${u.quote}"`).join(', ')}` : '';
        lines.push(`| ${mdCell(area.name)} | To be confirmed | ${mdCell(words)} |`);
      }
    }
    lines.push('');

    lines.push('## Original request', '', mdQuote(String(ctx.originalText).trim()), '');
    if (ctx.replyText && ctx.replyText.trim()) {
      lines.push('## Client reply', '', mdQuote(ctx.replyText.trim()), '');
    }

    lines.push('## Unclear wording');
    if (unclear.length === 0) lines.push('', '_None flagged._');
    else {
      lines.push('');
      for (const u of unclear) lines.push(`- **${u.label}** (${u.areaName}): "${u.quote}"`);
    }
    lines.push('');

    if (ctx.newScope && ctx.newScope.length > 0) {
      lines.push('## New or changed in the reply', '');
      for (const n of ctx.newScope) {
        lines.push(`- **${n.areaName}**: "${n.quote}"${n.compare ? ` (the original request said: ${n.compare})` : ''}`);
      }
      lines.push('');
    }

    lines.push('## Questions for the client', '');
    if (!ctx.questions || ctx.questions.length === 0) lines.push('_None._');
    else ctx.questions.forEach((q, i) => lines.push(`${i + 1}. ${questionLine(q)}`));
    lines.push('');

    lines.push('## Checklist', '');
    for (const area of ctx.areas) {
      const items = confirmed.filter((c) => c.area === area.id);
      if (items.length > 0) {
        for (const c of items) lines.push(`- [ ] ${area.name}: ${c.label} \u2014 "${c.quote}"${c.source === 'reply' ? ' (reply)' : ''}`);
      } else {
        lines.push(`- [ ] ${area.name}: To be confirmed`);
      }
    }
    lines.push('');

    if (ctx.editedBrief && ctx.editedBrief.trim()) {
      lines.push('## Brief as edited', '', '~~~text', ctx.editedBrief.trim(), '~~~', '');
    }
    return lines.join('\n').trim() + '\n';
  }

  global.BriefReadyReply = {
    READINESS_BANDS,
    computeReadiness,
    readinessFromAnalysis,
    compareReply,
    composeReply,
    buildMarkdown
  };
  // Also usable from Node.js for automated tests.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BriefReadyReply;
  }
})(typeof window !== 'undefined' ? window : globalThis);
