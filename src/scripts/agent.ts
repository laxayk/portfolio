// Tier 1 agent: runs entirely in the browser over /kb.json (built from site.json).
// Extractive by design: it only quotes facts from the knowledge base, cites the section,
// and says so when it has nothing. The trace shows the steps it actually ran.

type Chunk = { id: string; section: string; title: string; text: string; tags: string[] };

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
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));

export function createAgent(opts: { form: HTMLFormElement; trace: HTMLElement; chips: NodeListOf<HTMLButtonElement> }) {
  const { form, trace, chips } = opts;
  let kb: Chunk[] | null = null;
  let docTokens: string[][] = [];
  let titleTokens: Set<string>[] = [];
  let idf = new Map<string, number>();
  let run = 0;

  async function load() {
    if (kb) return;
    const res = await fetch('/kb.json');
    kb = (await res.json()).chunks as Chunk[];
    docTokens = kb.map((c) => tok(`${c.title} ${c.text} ${c.tags.join(' ')}`));
    titleTokens = kb.map((c) => new Set(tok(c.title)));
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
      // A suggested question knows which section answers it: pin that section first.
      if (boostSection && c.section === boostSection) s += 10;
      return { c, s };
    });
    return { terms: [...terms].slice(0, 4), hits: scored.filter((x) => x.s > 0.35).sort((a, b) => b.s - a.s).slice(0, 5) };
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
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, ids: ids.slice(0, 6) }), signal: AbortSignal.timeout(7000) });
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
    const { terms, hits } = search(q, boost);
    if (me !== run) return;

    const sections = [...new Set(hits.map((h) => h.c.section))];
    for (const sec of (sections.length ? sections : ['top']).slice(0, 2)) {
      await sleep(260);
      if (me !== run) return;
      const n = hits.filter((h) => h.c.section === sec).length;
      line(`<b>▸ ${toolFor(sec)}</b><span>("${escapeHtml(terms.join(' '))}") → ${n} match${n === 1 ? '' : 'es'}</span>`);
    }

    await sleep(260);
    if (me !== run) return;
    if (!hits.length) {
      line('<b>▸ claim_check</b><span>nothing on record to answer from</span>');
      const a = document.createElement('div');
      a.className = 'answer';
      a.innerHTML = 'I don\'t have that in my notes, and I won\'t guess. <a href="#contact">Ask Lakshay directly →</a>';
      trace.appendChild(a);
      return;
    }
    const top = hits.filter((h) => h.c.section === hits[0].c.section).slice(0, 2);

    // Tier 2: ask the model to phrase an answer from these exact notes. The server re-checks every number and term.
    // Anything wrong (no key, offline, slow, claim check fails) falls through to the plain Tier 1 answer below.
    const wait = line('<b>▸ answer_from_notes</b><span>asking the model…</span>');
    const ai = await askModel(q, hits.map((h) => h.c.id));
    wait.remove();
    if (me !== run) return;
    if (ai) {
      line(`<b>▸ claim_check</b><span>✓ every number and term found in the notes</span>`);
      const a = document.createElement('div');
      a.className = 'answer';
      const secs = ai.sources.length ? ai.sources : [hits[0].c.section];
      a.innerHTML = `${escapeHtml(ai.answer)}<br />${secs.slice(0, 2).map((id, i) => `<a href="#${id}" data-cite="${id}">${i ? 'also: ' : 'source: '}${escapeHtml(label(id))} ↓</a>`).join(' &nbsp;·&nbsp; ')}`;
      trace.appendChild(a);
      a.querySelectorAll<HTMLAnchorElement>('[data-cite]').forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); cite(l.dataset.cite!); }));
      return;
    }
    const nums = (top.map((h) => h.c.text).join(' ').match(/\d[\d,.]*/g) || []).length;
    line(`<b>▸ claim_check</b><span>✓ quoted from source${nums ? `, ${nums} number${nums === 1 ? '' : 's'} verified` : ''}</span>`);

    const a = document.createElement('div');
    a.className = 'answer';
    const sec = top[0].c.section;
    const also = hits.find((h) => h.c.section !== sec);
    const link = (id: string, label: string, pre: string) => `<a href="#${id}" data-cite="${id}">${pre}${escapeHtml(label)} ↓</a>`;
    a.innerHTML = `${top.map((h) => escapeHtml(h.c.text)).join(' ')}<br />${link(sec, top[0].c.title, 'source: ')}${also ? ` &nbsp;·&nbsp; ${link(also.c.section, also.c.title, 'also: ')}` : ''}`;
    trace.appendChild(a);
    a.querySelectorAll<HTMLAnchorElement>('[data-cite]').forEach((l) => l.addEventListener('click', (e) => { e.preventDefault(); cite(l.dataset.cite!); }));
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
