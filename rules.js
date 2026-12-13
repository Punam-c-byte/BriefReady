/**
 * BriefReady Rule Engine (Client-side, explainable phrase rules)
 * Principle: An assumption is never presented as a fact.
 * Every Confirmed and Unclear item stores its exact character span [startIndex, endIndex]
 * so quotes are strictly verified against the raw pasted text.
 */
(function (global) {
  'use strict';

  const DECISION_AREAS = [
    {
      id: 'pages',
      name: 'Pages & Sections',
      rankWeight: 1,
      missingQuestion: 'Which exact pages or sections should be included in scope (e.g., Home, About, Services, Contact)?'
    },
    {
      id: 'features',
      name: 'Features & Constraints',
      rankWeight: 2,
      missingQuestion: 'What specific features, integrations, or device/platform constraints are required?'
    },
    {
      id: 'deadline',
      name: 'Deadline',
      rankWeight: 3,
      missingQuestion: 'What exact calendar date or milestone do you need this delivered by?'
    },
    {
      id: 'content',
      name: 'Content & Access',
      rankWeight: 4,
      missingQuestion: 'Who is supplying final text copy, images/brand assets, and hosting/domain account access?'
    },
    {
      id: 'done',
      name: 'Definition of Done',
      rankWeight: 5,
      missingQuestion: 'What must be delivered, tested, and formally approved before we mark the project finished?'
    }
  ];

  // Improvement #1: Vague-term dictionary (Accuracy)
  // Deliberately explainable: only phrases listed here are flagged as Unclear.
  // Words outside this dictionary are not flagged, so reviewers should also read the original text.
  const VAGUE_TERM_DICTIONARY = [
    {
      pattern: /\b(asap|as soon as possible)\b/gi,
      area: 'deadline',
      priority: 1,
      label: 'Vague urgency',
      question: 'You mentioned needing this urgently—what exact calendar date or launch milestone are you targeting?'
    },
    {
      pattern: /\b(fast-loading|high-performing|high[- ]quality|future-proof|scalable|secure|seo-friendly|dynamic|flexible|robust|reliable|powerful|optimi[sz]ed)\b/gi,
      area: 'features',
      priority: 3,
      label: 'Unmeasured quality goal',
      question: 'Are there specific performance, SEO, scalability, or flexibility requirements we need to design for?'
    },
    {
      pattern: /\b(quick turnaround|fast turnaround|at your earliest convenience|as early as possible|at the earliest|short notice|in no time|in a hurry|right away|quickly|promptly|swiftly|rapidly|fast|soon|shortly|urgently|urgent|eventually|whenever|later)\b/gi,
      area: 'deadline',
      priority: 1,
      label: 'Vague timeline',
      question: 'What exact calendar date or milestone does your timeline refer to?'
    },
    {
      pattern: /\b(etc\.?|and more|and so on|and others|among other things|or similar|similar things|like that|various features|standard features|all the features|whatever else|anything else|whatever|everything|anything|as needed|as required|full-fledged|complete solution|end-to-end|room to grow)\b/gi,
      area: 'features',
      priority: 1,
      label: 'Open-ended scope',
      question: 'Could you list the exact features or future phases you have in mind instead of leaving scope open-ended?'
    },
    {
      pattern: /\b(modern|sleek|fresh|minimalist|minimal|clean|nice|attractive|eye-catching|professional|premium|stylish|beautiful|trendy|catchy|elegant|polished|vibrant|creative|unique|stunning|engaging|sophisticated|luxurious|aesthetic|fancy|slick|bold|playful|cool)\b/gi,
      area: 'features',
      priority: 4,
      label: 'Subjective visual style',
      question: 'What visual style do you mean—could you share 2 or 3 reference websites you like?'
    },
    {
      pattern: /\b(simple|basic|lightweight|easy to use|easy to update|easy to navigate|easy to manage|easy to maintain|easy to edit|easy-to-use|user-friendly|user friendly|intuitive|seamless|smooth|straightforward|effortless|hassle-free|convenient)\b/gi,
      area: 'features',
      priority: 2,
      label: 'Subjective UX/complexity',
      question: 'What specific user flows or simplicity constraints should we design around?'
    },
    {
      pattern: /\b(affordable|budget-friendly|reasonable|low[- ]cost|cost-effective|economical|inexpensive|within budget|tight budget|good value|cheap)\b/gi,
      area: 'features',
      priority: 2,
      label: 'Undefined budget constraint',
      question: 'What target budget range are you working within so we can scope features accordingly?'
    },
    {
      pattern: /\b(a few|a couple of|a handful of|several|numerous|multiple|many|lots of|plenty of|huge|massive|large|big|small|tiny)\b/gi,
      area: 'pages',
      priority: 2,
      label: 'Undefined size or quantity',
      question: 'Can you give exact numbers (how many pages, items, users, or products) instead of a rough size?'
    },
    {
      pattern: /\b(top[- ]quality|top-notch|high-end|world-class|state-of-the-art|cutting-edge|good|great|best|better|perfect|excellent|amazing|awesome|outstanding|impressive)\b/gi,
      area: 'features',
      priority: 3,
      label: 'Vague quality or finish',
      question: 'What would "good" look like here\u2014what specific result, standard, or example would show the work is done well?'
    }
  ];

  // Explicit Confirmed Phrase Rules (explainable regex patterns mapped to the 5 decision areas)
  const CONFIRMED_RULES = [
    // 1. Pages & Sections / Primary Deliverable
    {
      area: 'pages',
      label: 'Page count specified',
      pattern: /\b(\d+\s*[-–]?\s*page(?:s)?(?:\s+(?:website|site))?)\b/gi
    },
    {
      area: 'pages',
      label: 'Listed page/section names',
      pattern: /\b((?:home|about|services|pricing|contact|faq|blog|portfolio)(?:\s*,\s*(?:home|about|services|pricing|contact|faq|blog|portfolio|(?:and\s+)?(?:a\s+)?(?:home|about|services|pricing|contact|faq|blog|portfolio)(?:\s+(?:page|section))?))+)\b/gi
    },
    {
      area: 'pages',
      label: 'Named pages or sections',
      pattern: /\b((?:home|landing|about(?:\s+us)?|services?|pricing|contact(?:\s+us)?|portfolio|blog|faq|testimonials?|hero|footer|team|careers?)\s+(?:page|section|pages|sections))\b/gi
    },
    {
      area: 'deliverable',
      label: 'Core deliverable stated',
      pattern: /\b((?:build|building|create|creating|redesign|redesigning|design|designing|develop|developing|launch|launching|make|making|need|needs|want|wants|looking\s+for|require|requires)\s+(?:a|an|our|the)?\s*(?:[a-z0-9-]+\s+){0,3}(?:website|web\s*app|mobile\s*app|app|landing\s*page|online\s+store|store|portal|site)|(?:website|web\s*app|landing\s*page)\s+(?:development|redesign|build))\b/gi
    },

    // 2. Features & Constraints
    {
      area: 'features',
      label: 'Requested feature',
      pattern: /\b((?:contact|lead|inquiry|signup|login|booking|order)\s+form|(?:online\s+)?booking(?:\s+system)?|appointment\s+scheduling|user\s+login|authentication|search\s+bar|newsletter(?:\s+signup)?|live\s+chat|payment(?:\s+integration)?|checkout|shopping\s+cart|admin\s+dashboard|cms|analytics)\b/gi
    },
    {
      area: 'features',
      label: 'Platform or tech constraint',
      pattern: /\b((?:built\s+(?:with|in|on)\s+)?(?:wordpress|webflow|shopify|wix|squarespace|react|next\.js|html(?:\/css\/js)?|github\s+pages|stripe|paypal|calendly|google\s+analytics))\b/gi
    },
    {
      area: 'features',
      label: 'Device or browser constraint',
      pattern: /\b((?:mobile\s+and\s+desktop|desktop\s+and\s+mobile|mobile-friendly|responsive\s+layout|works\s+on\s+mobile(?:\s+and\s+desktop)?|multilingual|english\s+and\s+[a-z]+))\b/gi
    },

    // 3. Content & Access
    {
      area: 'content',
      label: 'Content ownership stated',
      pattern: /\b((?:we(?:'ll|\s+will)?|i(?:'ll|\s+will)?|client\s+will|you(?:'ll|\s+will)?)\s+(?:provide|send|supply|share|write|handle)\s+(?:the\s+|all\s+)?(?:copy|text|content|images?|photos?|logo|brand\s+assets?|branding|brand\s+guidelines)(?:\s+and\s+(?:initial\s+|final\s+)?(?:copy|text|content|images?|photos?|logo|brand\s+assets?))?)\b/gi
    },
    {
      area: 'content',
      label: 'Account or domain access stated',
      pattern: /\b((?:domain|hosting|dns|cpanel|repo|github|cms)\s+(?:is\s+(?:on|with)\s+[a-z0-9.-]+|access\s+(?:will\s+be\s+)?(?:shared|provided))|we\s+already\s+have\s+(?:a\s+)?(?:domain|hosting|logo|brand\s+guidelines))\b/gi
    },

    // 4. Deadline (Concrete calendar dates or fixed durations only)
    {
      area: 'deadline',
      label: 'Concrete target date or timeframe',
      pattern: /\b((?:by|before|on)\s+(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|end\s+of\s+(?:this\s+month|next\s+month|q[1-4]))|within\s+\d+\s+(?:days?|weeks?|months?))\b/gi
    },

    // 5. Definition of Done
    {
      area: 'done',
      label: 'Approval or handoff criteria stated',
      pattern: /\b((?:final\s+)?(?:sign-off|approval)\s+(?:by|from)\s+[a-z\s]+|deployed\s+to\s+(?:our\s+)?(?:live\s+)?(?:domain|production|server)|tested\s+on\s+[a-z\s,&]+|handoff\s+(?:guide|documentation|training))\b/gi
    }
  ];

  function getAreaMeta(areaId) {
    if (areaId === 'deliverable') {
      return { id: 'deliverable', name: 'Deliverable', rankWeight: 1 };
    }
    return DECISION_AREAS.find((a) => a.id === areaId) || DECISION_AREAS[0];
  }

  function overlapsExisting(spans, start, end) {
    return spans.some((s) => !(end <= s.startIndex || start >= s.endIndex));
  }

  function collectMatches(rawText, rules, status, occupiedSpans) {
    const items = [];
    let counter = 1;

    for (const rule of rules) {
      const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
      let match;
      while ((match = regex.exec(rawText)) !== null) {
        const matchedText = match[1] || match[0];
        const offsetInsideMatch = match[0].indexOf(matchedText);
        const startIndex = match.index + Math.max(0, offsetInsideMatch);
        const endIndex = startIndex + matchedText.length;

        if (!matchedText.trim()) continue;
        if (overlapsExisting(occupiedSpans.filter((o) => o.area === rule.area), startIndex, endIndex)) continue;

        // Exact quote integrity invariant (Slide 9)
        const quote = rawText.slice(startIndex, endIndex);
        if (quote !== matchedText) continue;

        const spanRecord = { startIndex, endIndex, area: rule.area };
        occupiedSpans.push(spanRecord);

        const areaMeta = getAreaMeta(rule.area);
        items.push({
          id: `${status.toLowerCase()}-${counter++}-${startIndex}`,
          status,
          area: rule.area,
          areaName: areaMeta.name,
          label: rule.label,
          quote,
          startIndex,
          endIndex,
          priority: rule.priority || areaMeta.rankWeight,
          question: rule.question || null
        });
      }
    }

    return items;
  }

  /**
   * Analyzes raw pasted text and returns Confirmed, Unclear, Missing,
   * prioritized client questions, and a Confirmed-only brief/checklist.
   */
  function analyzeRequest(rawText) {
    const text = typeof rawText === 'string' ? rawText : '';
    const trimmed = text.trim();

    if (!trimmed) {
      return {
        rawText: text,
        confirmed: [],
        unclear: [],
        missing: [],
        questions: [],
        briefText: '',
        checklistItems: [],
        verificationPassed: true
      };
    }

    // Unclear and Confirmed matches are tracked separately, so a phrase like
    // "Build a modern website" can be Confirmed as a deliverable while "modern"
    // inside it is still flagged as Unclear.
    const unclearSpans = [];
    const confirmedSpans = [];

    const unclear = collectMatches(text, VAGUE_TERM_DICTIONARY, 'UNCLEAR', unclearSpans);
    const confirmed = collectMatches(text, CONFIRMED_RULES, 'CONFIRMED', confirmedSpans);

    // Sort spans by position in original text
    confirmed.sort((a, b) => a.startIndex - b.startIndex);
    unclear.sort((a, b) => a.startIndex - b.startIndex);

    // Check which of the 5 decision areas have NO Confirmed evidence
    const missing = [];
    let missingCounter = 1;
    for (const area of DECISION_AREAS) {
      const hasConfirmed = confirmed.some((item) => item.area === area.id);
      if (!hasConfirmed) {
        const hasUnclear = unclear.some((item) => item.area === area.id);
        missing.push({
          id: `missing-${missingCounter++}-${area.id}`,
          status: 'MISSING',
          area: area.id,
          areaName: area.name,
          label: hasUnclear ? `No confirmed ${area.name.toLowerCase()} (only vague phrasing)` : `${area.name} not mentioned`,
          quote: null,
          startIndex: null,
          endIndex: null,
          priority: area.rankWeight,
          question: area.missingQuestion
        });
      }
    }

    // Improvement #2: Prioritized Question Ranking (what blocks scoping most comes first)
    const questionCandidates = [];
    const seenQuestions = new Set();

    for (const item of [...missing, ...unclear]) {
      if (!item.question) continue;
      const key = `${item.area}:${item.question}`;
      if (seenQuestions.has(key)) continue;
      seenQuestions.add(key);

      questionCandidates.push({
        id: `q-${item.id}`,
        sourceItemId: item.id,
        status: item.status,
        area: item.area,
        areaName: item.areaName,
        quote: item.quote,
        priority: item.priority,
        question: item.question
      });
    }

    questionCandidates.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      // Missing items (complete gaps) rank ahead of Unclear refinements at same priority
      if (a.status !== b.status) return a.status === 'MISSING' ? -1 : 1;
      return 0;
    });

    // Build the full draft brief: original request, Confirmed, Unclear, Missing,
    // deliverables checklist and client questions. Nothing here is invented:
    // Confirmed and Unclear items quote the client's own words.
    const checklistItems = [];
    const briefAreas = [{ id: 'deliverable', name: 'Deliverable' }, ...DECISION_AREAS];
    const briefLines = ['DRAFT PROJECT BRIEF', '', 'ORIGINAL REQUEST', trimmed, ''];

    briefLines.push('CONFIRMED REQUIREMENTS (quoted from the client)');
    if (confirmed.length === 0) {
      briefLines.push('- None detected yet.');
    } else {
      for (const area of briefAreas) {
        const areaConfirmed = confirmed.filter((c) => c.area === area.id);
        for (const c of areaConfirmed) {
          briefLines.push(`- ${area.name} / ${c.label}: "${c.quote}"`);
          checklistItems.push({
            id: `chk-${c.id}`,
            areaName: area.name,
            label: `${c.label} \u2014 "${c.quote}"`
          });
        }
      }
    }
    briefLines.push('');

    briefLines.push('UNCLEAR WORDING (needs the client to explain)');
    if (unclear.length === 0) {
      briefLines.push('- None flagged.');
    } else {
      for (const u of unclear) {
        briefLines.push(`- ${u.areaName} / ${u.label}: "${u.quote}"`);
      }
    }
    briefLines.push('');

    briefLines.push('MISSING DECISIONS (not stated in the request)');
    if (missing.length === 0) {
      briefLines.push('- None.');
    } else {
      for (const m of missing) {
        briefLines.push(`- ${m.areaName}: ${m.label}`);
      }
    }
    briefLines.push('');

    briefLines.push('DELIVERABLES CHECKLIST (confirmed items only)');
    if (checklistItems.length === 0) {
      briefLines.push('[ ] Nothing confirmed yet \u2014 ask the questions below first.');
    } else {
      for (const item of checklistItems) {
        briefLines.push(`[ ] ${item.areaName}: ${item.label}`);
      }
    }
    briefLines.push('');

    briefLines.push('QUESTIONS FOR THE CLIENT (biggest blockers first)');
    if (questionCandidates.length === 0) {
      briefLines.push('- None.');
    } else {
      questionCandidates.forEach((q, idx) => {
        briefLines.push(`${idx + 1}. (${q.areaName}) ${q.question}`);
      });
    }

    // Self-verify Slide 9 test: every quote must match rawText.slice(startIndex, endIndex)
    const verificationPassed = [...confirmed, ...unclear].every(
      (item) => text.slice(item.startIndex, item.endIndex) === item.quote
    );

    return {
      rawText: text,
      confirmed,
      unclear,
      missing,
      questions: questionCandidates,
      briefText: briefLines.join('\n').trim(),
      checklistItems,
      verificationPassed
    };
  }

  global.BriefReadyRules = {
    DECISION_AREAS,
    VAGUE_TERM_DICTIONARY,
    analyzeRequest
  };
})(window);