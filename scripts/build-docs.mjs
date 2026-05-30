// Render README.md into a self-contained docs page at site/index.html.
// The README is the single source of truth; this just styles it for GitHub Pages.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import MarkdownIt from "markdown-it";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "site");

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });

// GitHub-compatible heading slugs, e.g. "`ref` — lazy" -> "ref--lazy".
// Like GitHub, punctuation is dropped and each whitespace char becomes a hyphen
// (consecutive hyphens are NOT collapsed).
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s/g, "-");

// Parse once so we can add heading ids and harvest a table of contents.
const source = readFileSync(join(root, "README.md"), "utf8");
const tokens = md.parse(source, {});
const toc = [];
for (let i = 0; i < tokens.length; i++) {
  const t = tokens[i];
  if (t.type !== "heading_open" || (t.tag !== "h2" && t.tag !== "h3")) continue;
  const inline = tokens[i + 1];
  const id = slug(inline.content);
  t.attrSet("id", id);
  toc.push({ level: Number(t.tag.slice(1)), id, label: md.renderInline(inline.content) });
}

const body = md.renderer.render(tokens, md.options, {});
const nav = toc
  .map(({ level, id, label }) => `<a class="lvl-${level}" href="#${id}">${label}</a>`)
  .join("\n");

const repo = "https://github.com/WjcmeAFJb/bare-di";
const hljs = "https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>bare-di — a bare-bones, type-safe DI container for TypeScript</title>
<meta name="description" content="A tiny, type-safe dependency-injection container for TypeScript: singletons, per-scope instances, and lazy refs in ~120 lines." />
<link rel="stylesheet" href="${hljs}/styles/github-dark.min.css" />
<style>
  :root {
    --bg: #fbfcfe; --panel: #ffffff; --ink: #1c2430; --muted: #5b6b7c;
    --line: #e6ebf1; --accent: #4f46e5; --accent-weak: #eef0fe; --code-bg: #0d1117;
    --max: 1180px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b0e14; --panel: #11161f; --ink: #e6edf3; --muted: #9aa7b4;
      --line: #1e2733; --accent: #8b8cf9; --accent-weak: #1a1f3a; --code-bg: #0d1117;
    }
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; scroll-padding-top: 84px; }
  body {
    margin: 0; background: var(--bg); color: var(--ink);
    font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  header.top {
    position: sticky; top: 0; z-index: 10; backdrop-filter: blur(8px);
    background: color-mix(in srgb, var(--bg) 86%, transparent);
    border-bottom: 1px solid var(--line);
  }
  .top .inner {
    max-width: var(--max); margin: 0 auto; padding: 14px 24px;
    display: flex; align-items: center; gap: 12px;
  }
  .top .brand { font-weight: 700; letter-spacing: -0.02em; font-size: 18px; }
  .top .brand .dot { color: var(--accent); }
  .top .spacer { flex: 1; }
  .top a.ghlink {
    color: var(--ink); text-decoration: none; font-size: 14px; font-weight: 600;
    border: 1px solid var(--line); padding: 7px 12px; border-radius: 8px;
  }
  .top a.ghlink:hover { border-color: var(--accent); color: var(--accent); }
  .layout { max-width: var(--max); margin: 0 auto; display: flex; gap: 40px; padding: 0 24px; }
  nav.toc {
    width: 240px; flex: none; position: sticky; top: 84px; align-self: flex-start;
    max-height: calc(100vh - 100px); overflow: auto; padding: 28px 0; font-size: 14px;
  }
  nav.toc a {
    display: block; color: var(--muted); text-decoration: none;
    padding: 4px 12px; border-left: 2px solid transparent; line-height: 1.4;
  }
  nav.toc a:hover { color: var(--ink); }
  nav.toc a.lvl-3 { padding-left: 26px; font-size: 13px; }
  nav.toc a code { background: none; padding: 0; }
  main {
    min-width: 0; flex: 1; padding: 28px 0 96px;
  }
  main .content { max-width: 760px; }
  h1 { font-size: 2.4rem; letter-spacing: -0.03em; margin: 0.2em 0 0.3em; }
  h2 { font-size: 1.5rem; letter-spacing: -0.02em; margin-top: 2.4rem;
       padding-top: 0.6rem; border-top: 1px solid var(--line); }
  h3 { font-size: 1.15rem; margin-top: 1.8rem; }
  h1, h2, h3 { scroll-margin-top: 84px; }
  a { color: var(--accent); }
  p, li { color: var(--ink); }
  blockquote {
    margin: 1.2em 0; padding: 0.6em 1em; border-left: 4px solid var(--accent);
    background: var(--accent-weak); border-radius: 0 8px 8px 0; color: var(--ink);
  }
  blockquote p { margin: 0.3em 0; }
  code {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
    font-size: 0.88em; background: var(--accent-weak); color: inherit;
    padding: 0.15em 0.4em; border-radius: 5px;
  }
  pre {
    background: var(--code-bg); border: 1px solid var(--line); border-radius: 12px;
    padding: 16px 18px; overflow: auto; line-height: 1.5; font-size: 13.5px;
  }
  pre code { background: none; padding: 0; font-size: inherit; color: #e6edf3; }
  table { border-collapse: collapse; width: 100%; margin: 1.2em 0; font-size: 14.5px; }
  th, td { border: 1px solid var(--line); padding: 8px 12px; text-align: left; vertical-align: top; }
  th { background: var(--accent-weak); }
  hr { border: none; border-top: 1px solid var(--line); margin: 2.4rem 0; }
  footer { color: var(--muted); font-size: 14px; padding-top: 2rem; }
  @media (max-width: 880px) {
    nav.toc { display: none; }
    .layout { padding: 0 18px; }
  }
</style>
</head>
<body>
<header class="top">
  <div class="inner">
    <span class="brand">bare<span class="dot">·</span>di</span>
    <span class="spacer"></span>
    <a class="ghlink" href="${repo}">GitHub ↗</a>
  </div>
</header>
<div class="layout">
  <nav class="toc">${nav}</nav>
  <main><div class="content">${body}</div>
    <footer>Built from the project README · <a href="${repo}">WjcmeAFJb/bare-di</a></footer>
  </main>
</div>
<script src="${hljs}/highlight.min.js"></script>
<script>hljs.highlightAll();</script>
</body>
</html>
`;

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), html);
writeFileSync(join(outDir, ".nojekyll"), ""); // serve files as-is on GitHub Pages
console.log("Docs written to site/index.html (" + html.length + " bytes, " + toc.length + " TOC entries)");
