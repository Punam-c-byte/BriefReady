/**
 * BriefReady Rule Engine (Client-side, explainable phrase rules)
 * Known negation and hedging patterns are handled explicitly; unlisted wording can be missed.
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

  // Weights used by the scope readiness score (base areas sum to 90, plus Deliverable 10).
  const AREA_WEIGHTS = { pages: 20, features: 20, deadline: 20, content: 15, done: 15 };
  DECISION_AREAS.forEach((a) => { a.weight = AREA_WEIGHTS[a.id]; });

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
      pattern: /\b(next week|this week|next month|this month|end of the week|end of the month|coming weeks|quick turnaround|fast turnaround|at your earliest convenience|as early as possible|at the earliest|short notice|in no time|in a hurry|right away|quickly|promptly|swiftly|rapidly|fast|soon|shortly|urgently|urgent|eventually|whenever|later)\b/gi,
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
      pattern: /\b(make it pop(?:\s+a\s+bit)?|modern|sleek|fresh|minimalist|minimal|clean|nice|attractive|eye-catching|professional|premium|stylish|beautiful|trendy|catchy|elegant|polished|vibrant|creative|unique|stunning|engaging|sophisticated|luxurious|aesthetic|fancy|slick|bold|playful|cool)\b/gi,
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

  // Tentative needs ("might need help with hosting") are Unclear, never Confirmed.
  VAGUE_TERM_DICTIONARY.push({
    pattern: /\b((?:might|may|maybe|perhaps|possibly)\s+(?:also\s+)?(?:need|want|require)[^.?!\n,;]{0,60})/gi,
    area: 'features',
    priority: 2,
    label: 'Tentative need',
    question: 'You said you might need something. Is it in scope, optional, or not needed?'
  });

  // Words that signal a requirement is ruled out or only tentative.
  const NEGATION_PATTERN = /\b(?:not|no|never|without|don['\u2019]?t|dont|doesn['\u2019]t|won['\u2019]t|isn['\u2019]t|aren['\u2019]t|nothing|except|instead\s+of|rather\s+than|skip|exclude|excluding|avoid)\b/i;
  const HEDGE_BEFORE_PATTERN = /\b(?:maybe|perhaps|possibly|might|optional|optionally|not\s+sure|unsure|if\s+possible|nice\s+to\s+have|would\s+be\s+nice)\b/i;
  const HEDGE_AFTER_PATTERN = /\b(?:not\s+sure|unsure|maybe|perhaps|or\s+not|if\s+possible|optional|tbd|undecided)\b/i;
  const QUESTION_START_PATTERN = /^\s*(?:do|does|did|should|is|are|was|whether)\b/i;

  /**
   * Looks at the sentence around a possible Confirmed match.
   * Returns 'negated', 'tentative' or null, so a ruled-out or undecided
   * requirement is never presented as a confirmed fact.
   */
  function tentativeReason(text, start, end) {
    const before = text.slice(0, start);
    const sentStart = Math.max(
      before.lastIndexOf('.'), before.lastIndexOf('!'), before.lastIndexOf('?'), before.lastIndexOf('\n')
    ) + 1;
    let lead = before.slice(sentStart);
    // Only look at the clause that holds the match.
    const clauseBreak = Math.max(
      lead.toLowerCase().lastIndexOf(' but '), lead.toLowerCase().lastIndexOf(' though '),
      lead.toLowerCase().lastIndexOf(' however'), lead.lastIndexOf(';')
    );
    if (clauseBreak >= 0) lead = lead.slice(clauseBreak + 1);
    lead = lead.slice(-60);

    const after = text.slice(end);
    const sentEndRel = after.search(/[.!?\n;]/);
    const tail = sentEndRel === -1 ? after : after.slice(0, sentEndRel);
    const endsWithQuestion = sentEndRel !== -1 && after[sentEndRel] === '?';
    const fullSentence = text.slice(sentStart, end) + tail;

    if (NEGATION_PATTERN.test(lead)) return 'negated';
    if (HEDGE_BEFORE_PATTERN.test(lead)) return 'tentative';
    if (HEDGE_AFTER_PATTERN.test(tail.slice(0, 40))) return 'tentative';
    if (endsWithQuestion && QUESTION_START_PATTERN.test(fullSentence)) return 'tentative';
    return null;
  }

  // Explicit Confirmed Phrase Rules (explainable regex patterns mapped to the 5 decision areas)
  const CONFIRMED_RULES = [
    // 1. Pages & Sections / Primary Deliverable
    {
      area: 'pages',
      label: 'Page count specified',
      pattern: /\b((?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*[-–]?\s*(?:page|pages|section|sections|screen|screens)(?:\s+(?:website|site))?)\b/gi
    },
    {
      area: 'pages',
      label: 'Listed page/section names',
      pattern: /\b((?:home|about|services|pricing|contact|faq|blog|portfolio)(?:\s*(?:,\s*(?:and\s+)?|\s+and\s+)(?:a\s+)?(?:home|about|services|pricing|contact|faq|blog|portfolio))+(?:\s+(?:page|section|pages|sections))?)\b/gi
    },
    {
      area: 'pages',
      label: 'Named pages or sections',
      pattern: /\b((?:home|about(?:\s+us)?|services?|pricing|contact(?:\s+us)?|portfolio|blog|faq|testimonials?|hero|footer|team|careers?)\s+(?:page|section|pages|sections))\b/gi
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
      pattern: /\b((?:we(?:['\u2019]ll|\s+will)?|i(?:['\u2019]ll|\s+will)?|client\s+will|you(?:['\u2019]ll|\s+will)?)\s+(?:provide|send|supply|share|write|handle)\s+(?:the\s+|all\s+)?(?:copy|text|content|images?|photos?|logo|brand\s+assets?|branding|brand\s+guidelines)(?:\s+and\s+(?:initial\s+|final\s+)?(?:copy|text|content|images?|photos?|logo|brand\s+assets?))?)\b/gi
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
      pattern: /\b((?:by|before|on|until)\s+(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?|(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|end\s+of\s+(?:this\s+month|next\s+month|q[1-4]))|(?:within|in)\s+\d+\s+(?:days?|weeks?|months?))\b/gi
    },

    // 5. Definition of Done
    {
      area: 'done',
      label: 'Approval or handoff criteria stated',
      pattern: /\b((?:final\s+)?(?:sign-off|approval)\s+(?:by|from)\s+[a-z \t]+|deployed\s+to\s+(?:our\s+)?(?:live\s+)?(?:domain|production|server)|tested\s+on\s+[a-z ,&\t]+|handoff\s+(?:guide|documentation|training))\b/gi
    }
  ];

  const DELIVERABLE_AREA = {
    id: 'deliverable',
    name: 'Deliverable',
    rankWeight: 1,
    weight: 10,
    missingQuestion: 'What exactly should be built or delivered (for example a website, an app, a store)?'
  };

  const NUM = '(?:\\d[\\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty|hundred)';

  // Project-type rule packs. Each pack adds its own decision areas, Confirmed phrase rules
  // and vague phrases on top of the base rules. The "website" pack uses the base rules only.
  const PACKS = {
    website: {
      id: 'website', name: 'Website', areas: [], rules: [], vague: []
    },
    store: {
      id: 'store',
      name: 'Online store',
      areas: [
        { id: 'products', name: 'Products & catalogue', rankWeight: 1.5, weight: 15,
          missingQuestion: 'How many products will be in the store at launch, and who will supply product details and photos?' },
        { id: 'payments', name: 'Payments', rankWeight: 2.5, weight: 15,
          missingQuestion: 'Which payment methods must the store accept (for example cards, UPI, PayPal, cash on delivery)?' },
        { id: 'shipping', name: 'Shipping & tax', rankWeight: 3.5, weight: 10,
          missingQuestion: 'Which regions will you ship to, and how should shipping and tax be calculated?' }
      ],
      rules: [
        { area: 'products', label: 'Product count specified',
          pattern: new RegExp('\\b(' + NUM + '\\s+(?:products?|items?|skus?|listings?))\\b', 'gi') },
        { area: 'products', label: 'Catalogue source stated',
          pattern: /\b(product\s+(?:list|catalog(?:ue)?|data|sheet|csv|spreadsheet)|inventory\s+(?:list|sheet))\b/gi },
        { area: 'payments', label: 'Payment method named',
          pattern: /\b(stripe|paypal|razorpay|upi|apple\s+pay|google\s+pay|credit\s+cards?|debit\s+cards?|cash\s+on\s+delivery|net\s+banking|bank\s+transfer)\b/gi },
        { area: 'shipping', label: 'Shipping or tax rule stated',
          pattern: /\b(free\s+shipping|flat[- ]rate\s+shipping|(?:ship|shipping|deliver|delivery)\s+(?:only\s+)?(?:to|within|across)\s+[A-Za-z]+(?:\s+[A-Za-z]+)?|gst|vat|sales\s+tax)\b/gi }
      ],
      vague: [
        { pattern: /\b(smooth\s+checkout|safe\s+payments|secure\s+payments|fast\s+delivery|worldwide\s+shipping|international\s+shipping)\b/gi,
          area: 'shipping', priority: 3.5, label: 'Unspecified store promise',
          question: 'What exactly should the checkout, payment or delivery promise cover (regions, speed, providers)?' }
      ]
    },
    app: {
      id: 'app',
      name: 'Mobile app',
      areas: [
        { id: 'platform', name: 'Platforms', rankWeight: 1.5, weight: 15,
          missingQuestion: 'Which platforms must the app run on: iOS, Android, or both?' },
        { id: 'accounts', name: 'Accounts & data', rankWeight: 2.5, weight: 10,
          missingQuestion: 'Do users need accounts or login, and what data will the app store or sync?' },
        { id: 'release', name: 'Release & store listing', rankWeight: 3.5, weight: 10,
          missingQuestion: 'Who will publish the app to the App Store or Play Store, and who owns the developer accounts?' }
      ],
      rules: [
        { area: 'platform', label: 'Platform named',
          pattern: /\b(ios\s+and\s+android|android\s+and\s+ios|cross[- ]platform|flutter|react\s+native|ios|android|iphone|ipad)\b/gi },
        { area: 'accounts', label: 'Accounts or data requirement stated',
          pattern: /\b(user\s+accounts?|sign[- ]?up|sign[- ]?in|log[- ]?in|social\s+login|google\s+login|offline\s+mode|push\s+notifications?)\b/gi },
        { area: 'release', label: 'Store publishing stated',
          pattern: /\b(app\s+store|play\s+store|testflight|apk|developer\s+account)\b/gi }
      ],
      vague: [
        { pattern: /\b(like\s+(?:uber|instagram|tiktok|whatsapp|airbnb|amazon|netflix|facebook|zomato|swiggy)|works\s+everywhere)\b/gi,
          area: 'features', priority: 2, label: 'Comparison to another app',
          question: 'Which exact features of that app do you want, and which should be left out?' }
      ]
    },
    landing: {
      id: 'landing',
      name: 'Landing page',
      areas: [
        { id: 'cta', name: 'Call to action', rankWeight: 1.5, weight: 20,
          missingQuestion: 'What single action should visitors take (sign up, book a call, buy), and where does it lead?' },
        { id: 'tracking', name: 'Tracking & forms', rankWeight: 3.5, weight: 10,
          missingQuestion: 'Which analytics, ad pixels or form destinations (email, CRM) must be connected?' }
      ],
      rules: [
        { area: 'cta', label: 'Call to action stated',
          pattern: /\b((?:sign[- ]?up|book(?:ing)?\s+a\s+(?:call|demo|meeting)|get\s+a\s+quote|subscribe|buy\s+now|join\s+(?:the\s+)?waitlist|start\s+(?:a\s+)?free\s+trial)(?:\s+(?:button|form|link))?|call[- ]to[- ]action|cta)\b/gi },
        { area: 'tracking', label: 'Tracking or form destination stated',
          pattern: /\b(google\s+analytics|ga4|meta\s+pixel|facebook\s+pixel|hotjar|mailchimp|hubspot|zapier|google\s+tag\s+manager)\b/gi }
      ],
      vague: [
        { pattern: /\b(high[- ]converting|converts?\s+well|more\s+leads|lots?\s+of\s+leads|go\s+viral)\b/gi,
          area: 'cta', priority: 1.5, label: 'Unmeasured conversion goal',
          question: 'What conversion target would count as success (for example 50 sign-ups a month)?' }
      ]
    }
  };

  const PACK_OPTIONS = [
    { id: 'auto', name: 'Auto-detect' },
    { id: 'website', name: 'Website' },
    { id: 'store', name: 'Online store' },
    { id: 'app', name: 'Mobile app' },
    { id: 'landing', name: 'Landing page' }
  ];

  /** Picks a rule pack from the wording of the request. Falls back to the website pack. */
  function detectPack(text) {
    const t = String(text || '');
    if (/\b(online\s+store|e-?commerce|web\s*shop|storefront|shopify|woocommerce|shopping\s+cart|checkout|sell\s+(?:our\s+)?products?\s+online)\b/i.test(t)) return 'store';
    if (/\b(mobile\s+app|ios\s+app|android\s+app|iphone\s+app|app\s+store|play\s+store|flutter|react\s+native)\b/i.test(t)) return 'app';
    if (/\b(ios|android)\b/i.test(t) && /\bapp\b/i.test(t)) return 'app';
    if (/\blanding\s+page\b/i.test(t)) return 'landing';
    return 'website';
  }

  function getAreaMeta(areaId, areas) {
    if (areaId === 'deliverable') return DELIVERABLE_AREA;
    const list = areas || DECISION_AREAS;
    return list.find((a) => a.id === areaId) || DECISION_AREAS[0];
  }

  function overlapsExisting(spans, start, end) {
    return spans.some((s) => !(end <= s.startIndex || start >= s.endIndex));
  }

  function collectMatches(rawText, rules, status, occupiedSpans, tentativeItems, areas) {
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

        // Exact quote integrity invariant
        const quote = rawText.slice(startIndex, endIndex);
        if (quote !== matchedText) continue;

        // A requirement that is negated or hedged is not a fact: report it as Unclear instead.
        if (status === 'CONFIRMED' && tentativeItems) {
          const reason = tentativeReason(rawText, startIndex, endIndex);
          if (reason) {
            const meta = getAreaMeta(rule.area, areas);
            tentativeItems.push({
              id: `unclear-t${tentativeItems.length + 1}-${startIndex}`,
              status: 'UNCLEAR',
              area: rule.area,
              areaName: meta.name,
              label: `${reason === 'negated' ? 'Possibly ruled out' : 'Tentative wording'}: ${rule.label.toLowerCase()}`,
              quote,
              startIndex,
              endIndex,
              priority: meta.rankWeight,
              question: `You wrote "${quote}" in a sentence that rules it out or leaves it open. Should it be included, excluded or is it undecided?`
            });
            continue;
          }
        }

        const spanRecord = { startIndex, endIndex, area: rule.area };
        occupiedSpans.push(spanRecord);

        const areaMeta = getAreaMeta(rule.area, areas);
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
   * Builds the draft brief text and the checklist from CONFIRMED details only.
   * Every unresolved field is marked "To be confirmed"; Unclear wording is quoted,
   * never used as a fact. Used for the first brief and for the updated brief after a reply.
   */
  function buildBriefText(ctx) {
    const areas = ctx.areas;
    const confirmed = ctx.confirmed;
    const unclear = ctx.unclear;
    const tag = (c) => (c.source === 'reply' ? ' (client reply)' : '');
    const checklistItems = [];
    const lines = ['DRAFT PROJECT BRIEF'];
    if (ctx.packName) lines.push(`Project type: ${ctx.packName}`);
    lines.push('(Built only from details the client confirmed. Anything unresolved is marked To be confirmed.)', '', 'PROJECT FIELDS');

    for (const area of areas) {
      const items = confirmed.filter((c) => c.area === area.id);
      if (items.length > 0) {
        lines.push(`${area.name}: ${items.map((c) => `"${c.quote}"${tag(c)}`).join('; ')}`);
        for (const c of items) {
          checklistItems.push({
            id: `chk-${c.id}`,
            areaName: area.name,
            label: `${c.label} \u2014 "${c.quote}"${tag(c)}`,
            tbc: false
          });
        }
      } else {
        const areaUnclear = unclear.filter((u) => u.area === area.id);
        const note = areaUnclear.length
          ? ` (client wording unclear: ${areaUnclear.map((u) => `"${u.quote}"`).join(', ')})`
          : '';
        lines.push(`${area.name}: To be confirmed${note}`);
        checklistItems.push({ id: `chk-tbc-${area.id}`, areaName: area.name, label: 'To be confirmed', tbc: true });
      }
    }
    lines.push('', 'ORIGINAL REQUEST', ctx.originalText, '');

    if (ctx.replyText && ctx.replyText.trim()) {
      lines.push('CLIENT REPLY', ctx.replyText.trim(), '');
    }

    lines.push('UNCLEAR WORDING (needs the client to explain)');
    if (unclear.length === 0) {
      lines.push('- None flagged.');
    } else {
      for (const u of unclear) lines.push(`- ${u.areaName} / ${u.label}: "${u.quote}"`);
    }
    lines.push('');

    if (ctx.newScope && ctx.newScope.length > 0) {
      lines.push('NEW OR CHANGED IN THE REPLY (confirm the effect on scope, time and cost)');
      for (const n of ctx.newScope) {
        lines.push(`- ${n.areaName} / ${n.label}: "${n.quote}"${n.compare ? ` (original said: ${n.compare})` : ''}`);
      }
      lines.push('');
    }

    lines.push('DELIVERABLES CHECKLIST (confirmed items only; unresolved = To be confirmed)');
    for (const item of checklistItems) lines.push(`[ ] ${item.areaName}: ${item.label}`);
    lines.push('');

    lines.push('QUESTIONS FOR THE CLIENT (biggest blockers first)');
    if (!ctx.questions || ctx.questions.length === 0) {
      lines.push('- None.');
    } else {
      ctx.questions.forEach((q, idx) => lines.push(`${idx + 1}. (${q.areaName}) ${q.question}`));
    }

    return { text: lines.join('\n').trim(), checklistItems };
  }

  /**
   * Analyzes raw pasted text and returns Confirmed, Unclear, Missing,
   * prioritized client questions, and a Confirmed-only brief/checklist.
   * options.pack: 'auto' (default), 'website', 'store', 'app' or 'landing'.
   */
  function analyzeRequest(rawText, options) {
    const opts = options || {};
    const text = typeof rawText === 'string' ? rawText : '';
    const trimmed = text.trim();

    const packId = opts.pack && opts.pack !== 'auto' && PACKS[opts.pack] ? opts.pack : detectPack(text);
    const pack = PACKS[packId];
    const areas = DECISION_AREAS.concat(pack.areas);
    const allAreas = [DELIVERABLE_AREA, ...areas];
    const packInfo = { id: pack.id, name: pack.name };

    if (!trimmed) {
      return {
        rawText: text,
        confirmed: [],
        unclear: [],
        missing: [],
        questions: [],
        briefText: '',
        checklistItems: [],
        verificationPassed: true,
        pack: packInfo,
        areas: allAreas
      };
    }

    // Unclear and Confirmed matches are tracked separately, so a phrase like
    // "Build a modern website" can be Confirmed as a deliverable while "modern"
    // inside it is still flagged as Unclear.
    const unclearSpans = [];
    const confirmedSpans = [];

    const unclear = collectMatches(text, VAGUE_TERM_DICTIONARY.concat(pack.vague), 'UNCLEAR', unclearSpans, null, areas);
    const tentative = [];
    const confirmed = collectMatches(text, CONFIRMED_RULES.concat(pack.rules), 'CONFIRMED', confirmedSpans, tentative, areas);
    const seenTentative = new Set();
    for (const t of tentative) {
      const key = `${t.area}:${t.startIndex}:${t.endIndex}`;
      if (seenTentative.has(key)) continue;
      seenTentative.add(key);
      unclear.push(t);
    }

    // Sort spans by position in original text
    confirmed.sort((a, b) => a.startIndex - b.startIndex);
    unclear.sort((a, b) => a.startIndex - b.startIndex);

    // Check which decision areas have NO Confirmed evidence
    const missing = [];
    let missingCounter = 1;
    for (const area of allAreas) {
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

    const brief = buildBriefText({
      areas: allAreas,
      confirmed,
      unclear,
      questions: questionCandidates,
      originalText: trimmed,
      packName: pack.name
    });

    // Self-verify: every quote must match rawText.slice(startIndex, endIndex)
    const verificationPassed = [...confirmed, ...unclear].every(
      (item) => text.slice(item.startIndex, item.endIndex) === item.quote
    );

    return {
      rawText: text,
      confirmed,
      unclear,
      missing,
      questions: questionCandidates,
      briefText: brief.text,
      checklistItems: brief.checklistItems,
      verificationPassed,
      pack: packInfo,
      areas: allAreas
    };
  }

  global.BriefReadyRules = {
    DECISION_AREAS,
    DELIVERABLE_AREA,
    VAGUE_TERM_DICTIONARY,
    PACKS,
    PACK_OPTIONS,
    detectPack,
    buildBriefText,
    analyzeRequest
  };
  // Also usable from Node.js for automated tests.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.BriefReadyRules;
  }
})(typeof window !== 'undefined' ? window : globalThis);
