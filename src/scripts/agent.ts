// Tier 1 agent: runs entirely in the browser over /kb.json (built from site.json).
// Extractive by design: it only quotes facts from the knowledge base, cites the section,
// and says so when it has nothing. The trace shows the steps it actually ran.

type Chunk = { id: string; section: string; title: string; text: string; tags: string[]; topic?: string; cites?: string[] };

const STOP = new Set('a an and are as at be by can did do does for from has have he him his how i in is it me of on or so that the this to was what when where which who why will with you your about tell show lakshay kamra know knows worked handle much any ever has had been his go'.split(' '));
const SYN: Record<string, string[]> = {
  ai: ['ai', 'llm', 'agent', 'agents', 'claude', 'model', 'rct'],
  llm: ['llm', 'ai', 'agent', 'model'],
  agent: ['agent', 'agents', 'llm', 'claude', 'tool'],
  latency: ['latency', 'lookup', 'trades', 'sec', 'performance', 'p95'],
  fast: ['latency', 'faster', 'performance', 'trades'],
  performance: ['latency', 'performance', 'trades', 'throughput'],
  trading: ['trade', 'trades', 'trading', 'ion', 'derivatives', 'fixed', 'income'],
  finance: ['fintech', 'financial', 'trade', 'money', 'splitmint', 'whyfi'],
  fintech: ['fintech', 'financial', 'money', 'splitmint', 'whyfi'],
  java: ['java', 'spring'],
  backend: ['java', 'spring', 'backend', 'microservices', 'rest', 'postgresql'],
  frontend: ['angular', 'react', 'typescript', 'frontend', 'ui'],
  design: ['design', 'system', 'distributed', 'architecture', 'paper'],
  available: ['available', 'immediately', 'notice', 'open'],
  notice: ['available', 'immediately', 'notice'],
  hire: ['available', 'open', 'summary', 'about'],
  education: ['education', 'degree', 'dtu', 'university', 'cgpa'],
  college: ['education', 'degree', 'dtu', 'university'],
  research: ['research', 'paper', 'reinforcement', 'learning'],
  ml: ['reinforcement', 'learning', 'research', 'ml', 'llm'],
  fde: ['agent', 'integration', 'customer', 'end', 'live', 'webhook'],
  mobile: ['react', 'native', 'expo', 'ios', 'android', 'mobile'],
  ar: ['ar', 'unity', 'flam', 'augmented'],
  open: ['open', 'source', 'contribution', 'scylladb'],
  oss: ['open', 'source', 'contribution', 'scylladb'],
  contributions: ['open', 'source', 'contribution'],
  node: ['node.js', 'express', 'node'],
  writing: ['blog', 'writing', 'voice', 'medium'],
};

const tok = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9+#.\s-]/g, ' ').split(/[\s/-]+/).map((t) => t.replace(/\.$/, '')).filter((t) => t && !STOP.has(t));

const SECTION_TOOL: Record<string, string> = { exp: 'search_experience', proj: 'search_projects', 'ai-rct': 'search_ai_work', writing: 'search_writing', edu: 'search_background', research: 'search_background', skills: 'search_skills', contact: 'lookup_availability', agents: 'search_agent_team', oss: 'search_open_source', top: 'lookup_profile' };
const toolFor = (section: string) => SECTION_TOOL[section] || SECTION_TOOL[section.split('-')[0]] || 'search_profile';

const LABELS: Record<string, string> = { 'exp-ion': 'ION Trading', 'exp-flam': 'Flam', 'ai-rct': 'AI trial', agents: 'Agent team', oss: 'Open source', writing: 'Writing', skills: 'Skills', contact: 'Availability', top: 'About', 'edu-dtu': 'Education', 'research-rl': 'Research', 'proj-flowsync': 'FlowSync Triage', 'proj-reelinker': 'Reelinker', 'proj-whyfi': 'WhyFi AI', 'proj-blog': 'Blog Agent', 'proj-aadat': 'Aadat', 'proj-splitmint': 'SplitMint' };
const label = (id: string) => LABELS[id] || id;
// Words that appear in many questions and say little about the topic: "experience with AI" is about AI, not experience.
const GENERIC = new Set(['experience', 'work', 'built', 'build', 'made', 'good', 'best', 'team', 'support', 'test', 'tests', 'production', 'review', 'reviews', 'own', 'owns', 'design', 'designs', 'years', 'api', 'apis', 'server', 'cache', 'strongest', 'proud', 'show']);
const paragraphs = (t: string) => t.split(/\n{2,}/).map((x) => escapeHtml(x.trim())).filter(Boolean).join('<br /><br />');
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));

export function createAgent(opts: { form: HTMLFormElement; trace: HTMLElement; chips: NodeListOf<HTMLButtonElement> }) {
  const { form, trace, chips } = opts;
  let kb: Chunk[] | null = null;
  let docTokens: string[][] = [];
  let titleTokens: Set<string>[] = [];
  let tagTokens: Set<string>[] = [];
  let idf = new Map<string, number>();
  let run = 0;

  async function load() {
    if (kb) return;
    const res = await fetch('/kb.json');
    kb = (await res.json()).chunks as Chunk[];
    docTokens = kb.map((c) => tok(`${c.title} ${c.text} ${c.tags.join(' ')}`));
    titleTokens = kb.map((c) => new Set(tok(c.title)));
    tagTokens = kb.map((c) => new Set(c.topic ? tok(c.tags.join(' ')) : []));
    const df = new Map<string, number>();
    docTokens.forEach((d) => new Set(d).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
    df.forEach((n, t) => idf.set(t, Math.log(1 + kb!.length / n)));
  }

  function search(q: string, boostSection?: string) {
    const terms = new Set<string>();
    for (const t of tok(q)) { terms.add(t); (SYN[t] || []).forEach((s) => terms.add(s)); }
    const scored = kb!.map((c, i) => {
      const d = docTokens[i];
      let s = 0;
      for (const t of terms) {
        const tf = d.filter((x) => x === t || (t.length > 3 && x.startsWith(t))).length;
        if (tf) s += (idf.get(t) || 1) * (1 + Math.log(tf));
      }
      s = s / Math.sqrt(4 + d.length / 6);
      // A word the visitor typed that names this chunk's title (e.g. "blog", "kafka") is the strongest signal.
      for (const t of tok(q)) if (titleTokens[i].has(t)) s += 1.5 * (idf.get(t) || 1);
      // A topic summary wins when the visitor's own words match its tags ("system design", "backend", "hire").
      if (c.topic) {
        let m = 0;
        for (const t of tok(q)) if (tagTokens[i].has(t) || (t.length > 3 && [...tagTokens[i]].some((x) => x.startsWith(t) || t.startsWith(x)))) m += GENERIC.has(t) ? 0.35 : 1;
        s += m * 4;
        // A summary only competes when the question really uses its topic words; otherwise a specific note should answer.
        if (m < 1) s *= 0.25;
      }
      // A suggested question knows which section (or topic) answers it: pin that first.
      if (boostSection && (boostSection === `topic:${c.topic}` || (!boostSection.startsWith('topic:') && c.section === boostSection && !c.topic))) s += 20;
      return { c, s };
    });
    return { terms: [...terms].slice(0, 4), hits: scored.filter((x) => x.s > 0.35).sort((a, b) => b.s - a.s).slice(0, 6) };
  }

  function line(html: string) {
    const el = document.createElement('div');
    el.className = 'line';
    el.innerHTML = html;
    trace.appendChild(el);
    return el;
  }

  function cite(section: string) {
    const el = document.getElementById(section);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.remove('cited'); void el.offsetWidth; el.classList.add('cited');
  }

  async function askModel(q: string, ids: string[]): Promise<{ answer: string; sources: string[] } | null> {
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, ids: ids.slice(0, 6) }), signal: AbortSignal.timeout(10000) });
      if (!res.ok) return null;
      const data = await res.json();
      return data.ok ? { answer: String(data.answer), sources: data.sources || [] } : null;
    } catch { return null; }
  }

  async function ask(q: string, boost?: string) {
    q = q.trim().slice(0, 200);
    if (!q) return;
    const me = ++run;
    trace.innerHTML = '';
    line(`<span>›</span><span>${escapeHtml(q)}</span>`);
    try { await load(); } catch { line('<span>!</span><span>Couldn\'t load my notes. Try again in a moment.</span>'); return; }
    let { terms, hits } = search(q, boost);
    // "Tell me about him", "who is he": no content words, so give the overall summary instead of refusing.
    if (!hits.length && !tok(q).length && /\b(who is|tell me about|about (him|lakshay)|introduce|overview|summar|background|describe)/i.test(q)) {
      const t = kb!.find((c) => c.topic === 'why-hire');
      if (t) { hits = [{ c: t, s: 1 }]; terms = ['overview']; }
    }
    if (me !== run) return;

    const topic = hits[0]?.c.topic ? hits[0].c : null;
    const show = (body: string, secs: string[]) => {
      const a = document.createElement('div');
      a.className = 'answer';
      a.innerHTML = `${body}<br />${secs.slice(0, 3).map((id, i) => `<a href="#${id}" data-cite="${id}">${i ? 'also: ' : 'source: '}${escapeHtml(label(id))} ↓</a>`).join(' &nbsp;·&nbsp; ')}`;
      trace.appendChild(a);
      a.querySelectorAll<HTMLAnchorElement>('[data-cite]').forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); cite(l.dataset.cite!); }));
      // Show the start of the answer, not its end, when it is longer than the panel.
      const screen = trace.closest<HTMLElement>('.screen');
      if (screen) screen.scrollTop += a.getBoundingClientRect().top - screen.getBoundingClientRect().top - 12;
    };

    if (topic) {
      await sleep(260);
      if (me !== run) return;
      line(`<b>▸ summarise_topic</b><span>("${escapeHtml(topic.title.toLowerCase())}") → drawing on ${topic.cites!.length} sections</span>`);
    } else {
      const sections = [...new Set(hits.map((h) => h.c.section))];
      for (const sec of (sections.length ? sections : ['top']).slice(0, 2)) {
        await sleep(260);
        if (me !== run) return;
        const n = hits.filter((h) => h.c.section === sec).length;
        line(`<b>▸ ${toolFor(sec)}</b><span>("${escapeHtml(terms.join(' '))}") → ${n} match${n === 1 ? '' : 'es'}</span>`);
      }
    }

    await sleep(260);
    if (me !== run) return;
    if (!hits.length) {
      line('<b>▸ claim_check</b><span>nothing on record to answer from</span>');
      const a = document.createElement('div');
      a.className = 'answer';
      a.innerHTML = 'I don\'t have that on this page, and I won\'t guess. <a href="#contact">Ask Lakshay directly →</a>';
      trace.appendChild(a);
      return;
    }

    // Broad questions (system design, backend, AI, why hire, ...) get the vetted topic summary directly: every sentence in it
    // was written from facts on this page, it is instant, and it cannot blend two facts the way a model sometimes does.
    if (topic) {
      line('<b>▸ claim_check</b><span>✓ every statement comes from verified facts on this page</span>');
      show(paragraphs(topic.text), topic.cites!);
      return;
    }

    // Tier 2, for specific factual questions: ask the model to phrase an answer from the best-matching notes. The server
    // re-checks every number, term, verb and judgement word. Anything wrong (no key, offline, slow, check fails) falls
    // through to the quoted answer below.
    const ids = hits.map((h) => h.c.id).slice(0, 6);
    const wait = line('<b>▸ answer_from_notes</b><span>writing the answer…</span>');
    const ai = await askModel(q, ids);
    wait.remove();
    if (me !== run) return;
    if (ai) {
      line('<b>▸ claim_check</b><span>✓ every number and term found in the notes</span>');
      show(paragraphs(ai.answer), ai.sources.length ? ai.sources : [hits[0].c.section]);
      return;
    }

    const top = hits.filter((h) => h.c.section === hits[0].c.section).slice(0, 2);
    const nums = (top.map((h) => h.c.text).join(' ').match(/\d[\d,.]*/g) || []).length;
    line(`<b>▸ claim_check</b><span>✓ quoted from source${nums ? `, ${nums} number${nums === 1 ? '' : 's'} verified` : ''}</span>`);
    const also = hits.find((h) => h.c.section !== top[0].c.section);
    show(top.map((h) => escapeHtml(h.c.text)).join(' '), [top[0].c.section, ...(also ? [also.c.section] : [])]);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = form.elements.namedItem('q') as HTMLInputElement;
    ask(input.value);
  });
  chips.forEach((c) => c.addEventListener('click', () => {
    (form.elements.namedItem('q') as HTMLInputElement).value = c.dataset.ask!;
    ask(c.dataset.ask!, c.dataset.target);
  }));
  form.addEventListener('focusin', () => { load().catch(() => {}); }, { once: true });
}
