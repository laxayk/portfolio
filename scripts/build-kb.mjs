// Builds public/kb.json: small, citable chunks of site.json for the in-browser agent.
// Every chunk keeps the id of the page section it came from, so answers can cite and scroll to it.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const site = JSON.parse(readFileSync(new URL('../src/content/site.json', import.meta.url), 'utf8'));
const chunks = [];
const add = (section, title, text, tags = []) => chunks.push({ id: `c${chunks.length}`, section, title, text, tags });

const p = site.person;
add('top', 'About', `${p.summary} ${p.status}. Open to ${p.open_to}`, ['about', 'summary', 'available', 'hire']);
add('contact', 'Availability', `${p.name} is ${p.status.toLowerCase()}. Open to ${p.open_to} Based in ${p.location}.`, ['available', 'notice', 'location', 'relocate', 'remote', 'contact']);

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
for (const post of w.posts) add('writing', post.title, `System-design article on ${post.paper}. Lesson: ${post.lesson}`, ['system design', 'distributed systems', 'writing', 'medium']);

for (const pr of site.open_source.prs) add('oss', `${pr.repo}: ${pr.title}`, `Open-source pull request to ${pr.repo} (${pr.state}, ${pr.date}): ${pr.title}. ${pr.summary}`, ['open source', 'contribution', 'scylladb', 'driver', 'database', pr.repo]);

const ed = site.education;
add(ed.id, ed.school, `${ed.degree}, ${ed.school}, ${ed.period}, ${ed.score}.`, ['education', 'degree', 'college', 'dtu']);
const r = site.research;
add(r.id, r.title, `${r.role} of "${r.title}" (${r.venue}). ${r.summary}`, ['research', 'paper', 'reinforcement learning', 'ml']);

for (const s of site.skills) add('skills', `${s.group} skills`, `${s.group}: ${s.items.join(', ')}.`, s.items);

mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/kb.json', import.meta.url), JSON.stringify({ built: new Date().toISOString(), chunks }, null, 0));
console.log(`kb.json: ${chunks.length} chunks`);
