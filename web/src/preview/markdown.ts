// Markdown mit Obsidian-Syntax: Wikilinks (auch mit Alias/Überschrift),
// Einbettungen ![[…]], Callouts, Frontmatter als Tabelle, #Tags, ==Markierung==,
// Aufgabenlisten. Rohes HTML in Notizen wird nicht ausgeführt (html: false).
import MarkdownIt from "markdown-it";
type Md = InstanceType<typeof MarkdownIt>;
import { parse as parseYaml } from "yaml";
import { t } from "../../../shared/src/i18n.ts";
import { baseName, extOf, type FileRef, IMAGE_EXTS, joinPath, parentPath, rawUrl } from "../files/fileApi.ts";
import { highlightElement } from "./highlight.ts";

export interface MdContext {
  ref: FileRef; // die gerenderte Datei
  files: string[]; // alle Dateien des Stammordners (für Wikilinks)
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Wikilink-Ziel wie Obsidian auflösen: genauer Pfad, sonst kürzester Pfad mit passendem Namen
export function resolveLink(target: string, ctx: MdContext): string | null {
  const tg = target.trim().replace(/^\.?\//, "");
  if (!tg) return ctx.ref.path;
  const lower = tg.toLowerCase();
  const cands = [lower, `${lower}.md`];
  const dir = parentPath(ctx.ref.path);
  // relativ zum Ordner der Notiz
  for (const c of cands) {
    const rel = joinPath(dir, c).toLowerCase();
    const hit = ctx.files.find((f) => f.toLowerCase() === rel);
    if (hit) return hit;
  }
  for (const c of cands) {
    const hit = ctx.files.find((f) => f.toLowerCase() === c);
    if (hit) return hit;
  }
  const matches = ctx.files.filter((f) => {
    const fl = f.toLowerCase();
    return cands.some((c) => fl.endsWith(`/${c}`));
  });
  matches.sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  return matches[0] ?? null;
}

// Pfad aus einem normalen Markdown-Link relativ zur Notiz auflösen
function resolveRelative(href: string, ctx: MdContext): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) return null;
  let p = href.split("#")[0]!;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* bleibt */
  }
  const parts = (p.startsWith("/") ? p.slice(1) : joinPath(parentPath(ctx.ref.path), p)).split("/");
  const out: string[] = [];
  for (const x of parts) {
    if (x === "" || x === ".") continue;
    if (x === "..") out.pop();
    else out.push(x);
  }
  const path = out.join("/");
  return ctx.files.includes(path) ? path : ctx.files.includes(`${path}.md`) ? `${path}.md` : resolveLink(baseName(path), ctx);
}

function createMd(ctx: MdContext): Md {
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });

  // [[Ziel#Überschrift|Alias]] und ![[Datei|Breite]]
  md.inline.ruler.before("link", "wikilink", (state, silent) => {
    const src = state.src;
    let pos = state.pos;
    const embed = src.charCodeAt(pos) === 0x21; /* ! */
    if (embed) pos++;
    if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
    const end = src.indexOf("]]", pos + 2);
    if (end < 0) return false;
    const inner = src.slice(pos + 2, end);
    if (!inner || inner.includes("\n") || inner.includes("[[")) return false;
    if (!silent) {
      const tok = state.push(embed ? "obsidian_embed" : "wikilink", "", 0);
      tok.content = inner;
    }
    state.pos = end + 2;
    return true;
  });

  // ==markiert==
  md.inline.ruler.before("emphasis", "mark", (state, silent) => {
    const src = state.src;
    const pos = state.pos;
    if (src.charCodeAt(pos) !== 0x3d || src.charCodeAt(pos + 1) !== 0x3d) return false;
    const end = src.indexOf("==", pos + 2);
    if (end < 0 || end === pos + 2 || src.slice(pos + 2, end).includes("\n")) return false;
    if (!silent) {
      state.push("mark_open", "mark", 1);
      const tok = state.push("text", "", 0);
      tok.content = src.slice(pos + 2, end);
      state.push("mark_close", "mark", -1);
    }
    state.pos = end + 2;
    return true;
  });

  // #tag (nicht in Wörtern, nicht nur Ziffern)
  const TAG = /^#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/u;
  md.inline.ruler.before("text", "tag", (state, silent) => {
    const pos = state.pos;
    if (state.src.charCodeAt(pos) !== 0x23) return false;
    const prev = pos > 0 ? state.src[pos - 1]! : " ";
    if (!/\s|\(/.test(prev)) return false;
    const m = TAG.exec(state.src.slice(pos));
    if (!m) return false;
    if (!silent) {
      const tok = state.push("obsidian_tag", "", 0);
      tok.content = m[1]!;
    }
    state.pos += m[0].length;
    return true;
  });

  md.renderer.rules.wikilink = (tokens, idx) => {
    const inner = tokens[idx]!.content;
    const [targetPart, ...aliasParts] = inner.split("|");
    const alias = aliasParts.join("|");
    const [target, heading] = targetPart!.split("#");
    const path = resolveLink(target ?? "", ctx);
    const label = alias || (heading ? `${target ? `${target} › ` : ""}${heading}` : target) || inner;
    return path
      ? `<a class="wikilink" href="#" data-path="${esc(path)}"${heading ? ` data-heading="${esc(heading)}"` : ""}>${esc(label)}</a>`
      : `<a class="wikilink unresolved" href="#" title="${esc(t("Nicht gefunden: {ziel}", { ziel: target ?? "" }))}">${esc(label)}</a>`;
  };

  md.renderer.rules.obsidian_embed = (tokens, idx) => {
    const inner = tokens[idx]!.content;
    const [targetPart, ...rest] = inner.split("|");
    const [target, heading] = targetPart!.split("#");
    const path = resolveLink(target ?? "", ctx);
    if (!path) return `<span class="wikilink unresolved" title="${esc(t("Nicht gefunden"))}">![[${esc(inner)}]]</span>`;
    if (IMAGE_EXTS.has(extOf(path))) {
      const size = /^(\d+)(?:x(\d+))?$/.exec(rest[0] ?? "");
      return `<img class="md-img" alt="${esc(rest[0] && !size ? rest[0] : baseName(path))}" data-path="${esc(path)}"${size ? ` data-width="${size[1]}"` : ""} loading="lazy">`;
    }
    if (extOf(path) === "md") return `<div class="embed-note" data-path="${esc(path)}"${heading ? ` data-heading="${esc(heading)}"` : ""}></div>`;
    return `<a class="wikilink" href="#" data-path="${esc(path)}">${esc(baseName(path))}</a>`;
  };

  md.renderer.rules.obsidian_tag = (tokens, idx) => `<span class="md-tag">#${esc(tokens[idx]!.content)}</span>`;

  // normale Links: intern → data-path, extern → neuer Tab
  const linkOpen = md.renderer.rules.link_open ?? ((tks, i, o, _e, s) => s.renderToken(tks, i, o));
  md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
    const tok = tokens[idx]!;
    const href = String(tok.attrGet("href") ?? "");
    const internal = resolveRelative(href, ctx);
    if (internal) {
      tok.attrSet("href", "#");
      tok.attrSet("data-path", internal);
      tok.attrJoin("class", "wikilink");
    } else if (/^(https?:|mailto:|\/\/)/i.test(href)) {
      // extern (auch protokoll-relativ „//host“) immer in einem neuen Tab, nie anstelle von AgentDeck
      tok.attrSet("target", "_blank");
      tok.attrSet("rel", "noopener noreferrer");
    } else if (!href.startsWith("#")) {
      // alles andere (unbekannte Schemata, nicht auflösbare Pfade) führt nirgends hin
      tok.attrSet("href", "#");
      tok.attrSet("title", href);
    }
    return linkOpen(tokens, idx, opts, env, self);
  };

  // Bilder: relative Pfade über die Datei-API laden
  md.renderer.rules.image = (tokens, idx) => {
    const tok = tokens[idx]!;
    const src = String(tok.attrGet("src") ?? "");
    const alt = tok.content;
    const internal = resolveRelative(src, ctx);
    if (internal) return `<img class="md-img" alt="${esc(alt)}" data-path="${esc(internal)}" loading="lazy">`;
    if (/^https?:/i.test(src)) return `<span class="muted small" title="${esc(src)}">[${esc(t("externes Bild: {name}", { name: alt || src }))}]</span>`;
    return `<span class="wikilink unresolved">[${esc(t("Bild fehlt: {name}", { name: alt || src }))}]</span>`;
  };

  // Code-Blöcke: Sprache merken, Hervorhebung danach
  md.renderer.rules.fence = (tokens, idx) => {
    const tok = tokens[idx]!;
    const lang = tok.info.trim().split(/\s+/)[0] ?? "";
    return `<pre class="md-code"><code data-lang="${esc(lang)}">${esc(tok.content)}</code></pre>`;
  };
  return md;
}

export function splitFrontmatter(text: string): { data: Record<string, unknown> | null; body: string; error?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { data: null, body: text };
  try {
    const data = parseYaml(m[1]!) as unknown;
    return { data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {}, body: text.slice(m[0].length) };
  } catch (err) {
    return { data: null, body: text.slice(m[0].length), error: (err as Error).message };
  }
}

function fmValue(v: unknown): string {
  if (Array.isArray(v)) return v.map((x) => `<span class="chip">${esc(String(x))}</span>`).join(" ");
  if (v && typeof v === "object") return `<code>${esc(JSON.stringify(v))}</code>`;
  const s = String(v ?? "");
  const link = /^\[\[(.+)\]\]$/.exec(s);
  if (link) return `[[${esc(link[1]!)}]]`;
  return esc(s);
}

export function renderMarkdown(text: string, ctx: MdContext): string {
  const fm = splitFrontmatter(text);
  let head = "";
  if (fm.data && Object.keys(fm.data).length) {
    head = `<table class="frontmatter">${Object.entries(fm.data)
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${fmValue(v)}</td></tr>`)
      .join("")}</table>`;
  } else if (fm.error) head = `<p class="error small">${esc(t("Frontmatter fehlerhaft: {fehler}", { fehler: fm.error }))}</p>`;
  return head + createMd(ctx).render(fm.body);
}

// Ausschnitt einer Notiz ab einer Überschrift (für ![[Notiz#Überschrift]])
export function sectionOf(text: string, heading: string): string {
  const lines = splitFrontmatter(text).body.split("\n");
  const want = heading.trim().toLowerCase();
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#{1,6}\s+/, "").trim().toLowerCase() === want);
  if (start < 0) return `*${t("Überschrift „{name}“ nicht gefunden.", { name: heading })}*`;
  const level = /^(#+)/.exec(lines[start]!)![1]!.length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = /^(#{1,6})\s/.exec(lines[i]!);
    if (m && m[1]!.length <= level) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

const CALLOUT_ICONS: Record<string, string> = {
  note: "✎", info: "ℹ", tip: "💡", hint: "💡", important: "❗", success: "✔", check: "✔", done: "✔",
  question: "?", help: "?", faq: "?", warning: "⚠", caution: "⚠", attention: "⚠", failure: "✖", fail: "✖",
  missing: "✖", danger: "⚡", error: "⚡", bug: "🐞", example: "📋", quote: "❝", cite: "❝", abstract: "📄", summary: "📄", tldr: "📄", todo: "☐",
};

// Nachbearbeitung im DOM: Callouts, Aufgaben, Bilder, Code, Einbettungen
export function enhance(
  el: HTMLElement,
  ctx: MdContext,
  opts: { depth: number; maxDepth: number; loadNote: (path: string) => Promise<string | null> },
): void {
  // Callouts: > [!typ]+ Titel
  for (const bq of el.querySelectorAll<HTMLQuoteElement>(":scope blockquote")) {
    const p = bq.querySelector(":scope > p:first-child");
    const m = p && /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)/.exec(p.innerHTML.split("\n")[0] ?? "");
    if (!p || !m) continue;
    const type = m[1]!.toLowerCase();
    const box = document.createElement(m[2] ? "details" : "div");
    box.className = `callout callout-${type}`;
    if (m[2] === "+") box.setAttribute("open", "");
    const title = document.createElement(m[2] ? "summary" : "div");
    title.className = "callout-title";
    title.innerHTML = `<span class="callout-icon">${CALLOUT_ICONS[type] ?? "✎"}</span>${m[3] || esc(type.charAt(0).toUpperCase() + type.slice(1))}`;
    const rest = p.innerHTML.split("\n").slice(1).join("\n").replace(/^<br>\s*/, "");
    if (rest.trim()) p.innerHTML = rest;
    else p.remove();
    const body = document.createElement("div");
    body.className = "callout-body";
    while (bq.firstChild) body.appendChild(bq.firstChild);
    box.append(title, body);
    bq.replaceWith(box);
  }
  // Aufgabenlisten
  for (const li of el.querySelectorAll("li")) {
    const first = li.firstChild?.nodeType === Node.TEXT_NODE ? li.firstChild : li.firstElementChild?.tagName === "P" ? li.firstElementChild.firstChild : null;
    if (!first || first.nodeType !== Node.TEXT_NODE) continue;
    const m = /^\[([ xX/-])\]\s/.exec(first.textContent ?? "");
    if (!m) continue;
    first.textContent = (first.textContent ?? "").slice(m[0].length);
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = true;
    box.checked = m[1] !== " ";
    li.classList.add("task");
    if (box.checked) li.classList.add("done");
    first.parentNode!.insertBefore(box, first);
  }
  // Bilder
  for (const img of el.querySelectorAll<HTMLImageElement>("img.md-img[data-path]")) {
    img.src = rawUrl({ root: ctx.ref.root, path: img.dataset.path! });
    if (img.dataset.width) img.width = Number(img.dataset.width);
  }
  // Code hervorheben
  for (const code of el.querySelectorAll<HTMLElement>("pre.md-code > code[data-lang]")) {
    if (code.dataset.lang) void highlightElement(code, code.dataset.lang);
  }
  // Eingebettete Notizen (Tiefe begrenzt)
  for (const box of el.querySelectorAll<HTMLElement>(":scope .embed-note[data-path]")) {
    const path = box.dataset.path!;
    const heading = box.dataset.heading;
    const head = document.createElement("div");
    head.className = "embed-title";
    head.innerHTML = `<a class="wikilink" href="#" data-path="${esc(path)}">${esc(baseName(path).replace(/\.md$/i, ""))}${heading ? ` › ${esc(heading)}` : ""}</a>`;
    box.appendChild(head);
    if (opts.depth >= opts.maxDepth) {
      box.insertAdjacentHTML("beforeend", `<p class="muted small">${esc(t("Einbettung nicht weiter aufgelöst (Tiefe {tiefe}).", { tiefe: opts.maxDepth }))}</p>`);
      continue;
    }
    if (path === ctx.ref.path) {
      box.insertAdjacentHTML("beforeend", `<p class="muted small">${esc(t("Bettet sich selbst ein."))}</p>`);
      continue;
    }
    const inner = document.createElement("div");
    inner.className = "embed-body";
    inner.textContent = t("Lade …");
    box.appendChild(inner);
    void opts.loadNote(path).then((text) => {
      if (text === null) {
        inner.textContent = t("Nicht lesbar.");
        return;
      }
      const sub: MdContext = { ...ctx, ref: { root: ctx.ref.root, path } };
      inner.innerHTML = renderMarkdown(heading ? sectionOf(text, heading) : text, sub);
      enhance(inner, sub, { ...opts, depth: opts.depth + 1 });
    });
  }
}
