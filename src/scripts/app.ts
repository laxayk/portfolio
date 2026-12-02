import { createAgent } from './agent';

const root = document.documentElement;
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

/* ---- theme ---- */
document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
  const dark = root.dataset.theme
    ? root.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  store.set('theme', root.dataset.theme);
});

/* ---- recruiter / engineer view ---- */
const modeBtns = document.querySelectorAll<HTMLButtonElement>('[data-set-mode]');
const applyMode = (m: string) => {
  root.dataset.mode = m;
  modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setMode === m)));
};
applyMode(root.dataset.mode || 'recruiter');
modeBtns.forEach((b) => b.addEventListener('click', () => { applyMode(b.dataset.setMode!); store.set('mode', b.dataset.setMode!); }));

/* ---- reveal on scroll + AI race ---- */
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    if (e.target.hasAttribute('data-race')) setTimeout(() => e.target.classList.add('go'), 250);
    io.unobserve(e.target);
  }
}, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

/* ---- email: assembled on click so it never sits in the HTML as plain text ---- */
document.querySelectorAll<HTMLButtonElement>('[data-email-user]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const addr = `${btn.dataset.emailUser}@${btn.dataset.emailDomain}`;
    const label = btn.querySelector('[data-email-label]')!;
    try { await navigator.clipboard.writeText(addr); label.textContent = `Copied: ${addr}`; }
    catch { label.textContent = addr; }
  });
});

/* ---- agent console ---- */
createAgent({
  form: document.querySelector<HTMLFormElement>('[data-agent-form]')!,
  trace: document.querySelector<HTMLElement>('[data-agent-trace]')!,
  chips: document.querySelectorAll<HTMLButtonElement>('[data-ask]'),
});
