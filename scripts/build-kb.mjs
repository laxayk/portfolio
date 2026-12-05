// Builds public/kb.json: small, citable chunks of site.json for the in-browser agent.
// Every chunk keeps the id of the page section it came from, so answers can cite and scroll to it.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const site = JSON.parse(readFileSync(new URL('../src/content/site.json', import.meta.url), 'utf8'));
const chunks = [];
const add = (section, title, text, tags = [], extra = {}) => chunks.push({ id: `c${chunks.length}`, section, title, text, tags, ...extra });


// Pre-written, fact-checked topic summaries: broad questions ("system design", "why hire him") get a rounded answer
// instead of a raw fragment. Every sentence is built from facts that are elsewhere in site.json.
for (const t of site.topics) add(t.cites[0], t.title, t.text, t.tags, { topic: t.id, cites: t.cites });

const p = site.person;
add('top', 'About', `${p.summary} ${p.status}. Open to ${p.open_to}`, ['about', 'summary', 'available', 'hire']);
add('contact', 'Availability', `${p.name} is ${p.status.toLowerCase()}. Open to ${p.open_to} Based in ${p.location}. ${p.since}`, ['available', 'notice', 'location', 'relocate', 'remote', 'contact']);

for (const e of site.experience) {
  add(e.id, `${e.title}, ${e.company}`, `${e.company} (${e.period}, ${e.location}). ${e.domain}. ${e.lede}`, [e.company, ...e.stack]);
  for (const h of [...e.highlights, ...e.details]) add(e.id, `${e.company}`, h, e.stack);
}

const ai = site.ai;
add(ai.id, ai.title, `${ai.lede} It took ${ai.with_hours} hours with AI versus ${ai.without_hours} hours without: about ${Math.round(ai.without_hours / ai.with_hours)}x faster.`, ['ai', 'claude', 'productivity', 'rct']);
add(ai.id, 'How he uses AI day to day', ai.workflow.map(w => `${w.step}: ${w.text}`).join(' '), ['ai', 'claude code', 'workflow']);

for (const pr of site.projects) {
  add(pr.id, pr.name, `${pr.name} (${pr.kind}): ${pr.tagline} Stack: ${pr.stack.join(', ')}.`, [pr.kind, ...pr.stack]);
  for (const pt of pr.points) add(pr.id, pr.name, pt, pr.stack);
}

const t = site.agent_team;
add(t.id, t.title, `${t.lede} ${t.stats.map((x) => `${x.v} ${x.l}`).join(', ')}.`, ['agents', 'multi-agent', 'claude', 'claude code', 'reelinker', 'team', 'ai']);
for (const a of t.agents) add(t.id, `${a.name} agent`, `${a.name} agent: ${a.job}`, ['agent', 'claude', a.name]);
for (const r of t.rules) add(t.id, 'Agent team rules', r, ['agents', 'rules', 'guardrails', 'escalation']);

const w = site.writing;
for (const post of w.posts) add('writing', post.title, `He wrote “${post.title}”, a system-design breakdown of ${post.paper}. Takeaway: ${post.lesson}`, ['system design', 'distributed systems', 'writing', 'medium', 'article']);

for (const pr of site.open_source.prs) add('oss', `${pr.repo}: ${pr.title}`, `He ${pr.state === 'merged' ? 'has a merged' : 'has an open'} pull request to ${pr.repo} (${pr.date}), “${pr.title}”: ${pr.summary}`, ['open source', 'contribution', 'scylladb', 'driver', 'database', pr.repo]);

const ed = site.education;
add(ed.id, ed.school, `${ed.degree}, ${ed.school}, ${ed.period}, ${ed.score}.`, ['education', 'degree', 'college', 'dtu']);
const r = site.research;
add(r.id, r.title, `${r.role} of "${r.title}" (${r.venue}). ${r.summary}`, ['research', 'paper', 'reinforcement learning', 'ml']);

for (const s of site.skills) add('skills', `${s.group} skills`, `${s.group}: ${s.items.join(', ')}.`, s.items);

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/kb.json', import.meta.url), JSON.stringify({ built: new Date().toISOString(), chunks }, null, 0));
console.log(`kb.json: ${chunks.length} chunks`);

// ---- llms.txt and resume.json: generated from the same site.json so they never drift. No phone, address or email. ----
const base = 'https://lakshaykamra.pages.dev';
const lines = [
  `# ${p.name}`,
  `> ${p.headline}. ${p.status}. Based in ${p.location}.`,
  '',
  p.summary,
  '',
  `Open to: ${p.open_to}`,
  '',
  '## Experience',
  ...site.experience.map((e) => `- ${e.title}, ${e.company} (${e.period}): ${e.lede} ${e.highlights.join(' ')}`),
  '',
  '## Projects',
  ...site.projects.map((x) => `- ${x.name} (${x.kind}): ${x.tagline} Stack: ${x.stack.join(', ')}.${x.repo ? ` Code: ${x.repo}` : ''}${x.live ? ` Live: ${x.live}` : ''}`),
  '',
  `## ${site.agent_team.title}`,
  site.agent_team.lede,
  '',
  '## Open source',
  ...site.open_source.prs.map((x) => `- ${x.repo}: ${x.title} (${x.state}). ${x.url}`),
  '',
  '## Writing',
  ...site.writing.posts.map((x) => `- ${x.title} (${x.paper}): ${x.url}`),
  '',
  '## Skills',
  ...site.skills.map((s) => `- ${s.group}: ${s.items.join(', ')}`),
  '',
  `## Education\n- ${site.education.degree}, ${site.education.school}, ${site.education.period}, ${site.education.score}`,
  '',
  `## Links\n- Site: ${base}\n- LinkedIn: ${p.links.linkedin}\n- GitHub: ${p.links.github}\n- Medium: ${p.links.medium}\n- Résumé: ${base}/Lakshay_Kamra_Resume.pdf`,
  '',
  'Contact: use the "Copy email" button on the site (the address is not published here).',
  '',
];
writeFileSync(new URL('../public/llms.txt', import.meta.url), lines.join('\n'));

const jr = {
  $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
  basics: { name: p.name, label: 'Software Engineer', url: base, summary: p.summary, location: { city: 'Delhi', countryCode: 'IN' },
    profiles: [{ network: 'LinkedIn', url: p.links.linkedin }, { network: 'GitHub', url: p.links.github }, { network: 'Medium', url: p.links.medium }] },
  work: site.experience.map((e) => ({ name: e.company, position: e.title, location: e.location, summary: e.lede, highlights: e.highlights })),
  education: [{ institution: site.education.school, studyType: 'B.Tech', area: 'Mathematics and Computing', score: site.education.score, startDate: '2019', endDate: '2023' }],
  skills: site.skills.map((s) => ({ name: s.group, keywords: s.items })),
  projects: site.projects.map((x) => ({ name: x.name, description: x.tagline, highlights: x.points, keywords: x.stack, ...(x.repo || x.live ? { url: x.live || x.repo } : {}) })),
  publications: [{ name: site.research.title, publisher: site.research.venue, summary: site.research.summary }],
};
writeFileSync(new URL('../public/resume.json', import.meta.url), JSON.stringify(jr, null, 2));
console.log('llms.txt and resume.json written');
