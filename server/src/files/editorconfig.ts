// Liest .editorconfig-Dateien vom Ordner der Datei aufwärts bis zum Stammordner
// (oder bis root = true) und ermittelt die Werte für diese Datei.
import { basename, dirname, join, relative } from "node:path";
import type { FileTarget } from "./target.ts";

export interface EditorConfig {
  indent_style?: "space" | "tab";
  indent_size?: number;
  tab_width?: number;
  end_of_line?: "lf" | "crlf" | "cr";
  insert_final_newline?: boolean;
  trim_trailing_whitespace?: boolean;
  charset?: string;
}

// EditorConfig-Glob → RegExp (*, **, ?, [abc], {a,b}, {1..3} vereinfacht)
function globRe(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      if (end < 0) {
        re += "\\{";
        continue;
      }
      const alts = glob.slice(i + 1, end).split(",").map((a) => a.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"));
      re += `(?:${alts.join("|")})`;
      i = end;
    } else if (c === "[") {
      const end = glob.indexOf("]", i);
      if (end < 0) re += "\\[";
      else {
        re += `[${glob.slice(i + 1, end).replace(/^!/, "^")}]`;
        i = end;
      }
    } else re += c.replace(/[.+^$()|\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function parse(text: string): { root: boolean; sections: { glob: string; props: Record<string, string> }[] } {
  let root = false;
  const sections: { glob: string; props: Record<string, string> }[] = [];
  let cur: { glob: string; props: Record<string, string> } | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const sec = /^\[(.*)\]$/.exec(line);
    if (sec) {
      cur = { glob: sec[1]!, props: {} };
      sections.push(cur);
      continue;
    }
    const kv = /^([^=:]+)[=:](.*)$/.exec(line);
    if (!kv) continue;
    const k = kv[1]!.trim().toLowerCase();
    const v = kv[2]!.trim().toLowerCase();
    if (!cur) {
      if (k === "root" && v === "true") root = true;
    } else cur.props[k] = v;
  }
  return { root, sections };
}

export async function editorConfigFor(target: FileTarget, rootReal: string, fileAbs: string): Promise<EditorConfig> {
  const files: string[] = [];
  let dir = dirname(fileAbs);
  for (;;) {
    files.push(dir);
    if (dir === rootReal || !dir.startsWith(rootReal) || dir === "/") break;
    dir = dirname(dir);
  }
  const found: { dir: string; text: string }[] = [];
  for (const d of files) {
    try {
      const head = await target.readHead(join(d, ".editorconfig"), 64 * 1024);
      const text = head.toString("utf8");
      found.push({ dir: d, text });
      if (parse(text).root) break;
    } catch {
      /* keine Datei */
    }
  }
  const props: Record<string, string> = {};
  // äußere zuerst, innere überschreiben
  for (const f of found.reverse()) {
    const rel = relative(f.dir, fileAbs);
    for (const s of parse(f.text).sections) {
      const glob = s.glob.includes("/") ? s.glob.replace(/^\//, "") : `**/${s.glob}`;
      if (globRe(glob).test(rel) || (!s.glob.includes("/") && globRe(s.glob).test(basename(fileAbs)))) Object.assign(props, s.props);
    }
  }
  const out: EditorConfig = {};
  if (props.indent_style === "space" || props.indent_style === "tab") out.indent_style = props.indent_style;
  const size = Number(props.indent_size);
  if (Number.isInteger(size) && size > 0 && size <= 16) out.indent_size = size;
  const tw = Number(props.tab_width);
  if (Number.isInteger(tw) && tw > 0 && tw <= 16) out.tab_width = tw;
  if (props.indent_size === "tab" && out.tab_width) out.indent_size = out.tab_width;
  if (props.end_of_line === "lf" || props.end_of_line === "crlf" || props.end_of_line === "cr") out.end_of_line = props.end_of_line;
  if (props.insert_final_newline) out.insert_final_newline = props.insert_final_newline === "true";
  if (props.trim_trailing_whitespace) out.trim_trailing_whitespace = props.trim_trailing_whitespace === "true";
  if (props.charset) out.charset = props.charset;
  return out;
}
