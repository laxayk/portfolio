# Portfolio: an agent that answers only from verified facts

**Live: https://lakshaykamra.pages.dev**

Portfolio of Lakshay Kamra. Astro, static output, with a small in-browser agent that answers questions about me from `src/content/site.json` and cites the section it used.

```bash
npm install
npm run dev       # builds public/kb.json, then serves on http://localhost:4321
npm run build     # static site in dist/
```

- `src/content/site.json`: the only content source, for both the page and the agent. Facts only.
- `scripts/build-kb.mjs`: splits site.json into citable chunks (`public/kb.json`).
- `src/scripts/agent.ts`: Tier 1 agent (retrieval + trace + claim check), no network calls beyond kb.json.
