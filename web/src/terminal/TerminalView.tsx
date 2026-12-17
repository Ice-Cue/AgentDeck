// Ein xterm.js-Terminal, das sich per WebSocket an eine tmux-Sitzung hängt.
// Verbindungsabbrüche werden automatisch überbrückt; die Sitzung läuft auf dem Server weiter.
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SelInfo, SelPoint, TermServerMsg } from "../../../shared/src/api.ts";
import { getSetting, getState, toast, useAppState } from "../state/store.ts";
import { currentBase, currentTokens } from "../theme/theme.ts";
import { changeTerminalFont } from "./fontSize.ts";
import { registerWriter, setLastActiveSession, uploadImages } from "./images.ts";
import { xtermTheme } from "./xtermTheme.ts";
import { registerFileLinks } from "./fileLinks.ts";
import { openBugReport } from "../ui/BugReport.tsx";
import { openTerminalText } from "./TextSheet.tsx";
import { showContextMenu } from "../files/ContextMenu.tsx";
import { FILE_DRAG_TYPE, insertFileIntoSession, readFileDrag } from "../files/fileActions.ts";
import { t, tn } from "../../../shared/src/i18n.ts";
import { api } from "../api.ts";

// Zelle im Terminal (Spalte c, Zeile r, ab 1)
type Cell = { c: number; r: number };
const before = (p: Cell, q: Cell) => p.r < q.r || (p.r === q.r && p.c < q.c);

export type ConnState = { kind: "verbinde" } | { kind: "verbunden" } | { kind: "getrennt"; retryIn: number } | { kind: "beendet"; message: string };

interface Props {
  sessionId: string;
  onState?: (s: ConnState) => void;
  onTitle?: (title: string) => void;
  onFocusTerminal?: (focus: () => void) => void;
  // KI-Sitzung: beim Blättern im Verlauf Claudes Eingabekasten und Statuszeile unten festhalten
  promptMirror?: boolean;
}

// Kopie von Claudes unterem Block (Eingabekasten, Statuszeile) unten über dem Terminal, solange im Verlauf
// geblättert wird. Eigenes kleines xterm mit Schrift und Farben des Haupt-Terminals; nimmt keine Maus an,
// damit Mausrad und Markieren weiter beim Terminal darunter ankommen.
function PromptMirror({ lines, main }: { lines: string[]; main: Terminal }) {
  const box = useRef<HTMLDivElement>(null);
  const mirror = useRef<Terminal | null>(null);
  const content = lines.join("\n");
  useEffect(() => {
    const o = main.options;
    const x = new Terminal({
      cols: main.cols,
      rows: Math.max(1, lines.length),
      disableStdin: true,
      scrollback: 0,
      cursorBlink: false,
      allowProposedApi: true,
      theme: o.theme,
      fontFamily: o.fontFamily,
      fontSize: o.fontSize,
      lineHeight: o.lineHeight,
      letterSpacing: o.letterSpacing,
    });
    x.loadAddon(new Unicode11Addon());
    x.unicode.activeVersion = "11";
    x.open(box.current!);
    mirror.current = x;
    return () => {
      x.dispose();
      mirror.current = null;
    };
    // nur einmal je Haupt-Terminal anlegen; Größe und Inhalt zieht der nächste Effekt nach
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [main]);
  useEffect(() => {
    const x = mirror.current;
    if (!x) return;
    const rows = content.split("\n");
    if (x.cols !== main.cols || x.rows !== rows.length) x.resize(main.cols, rows.length);
    x.reset();
    x.write("\x1b[?25l" + rows.join("\r\n"));
  }, [content, main]);
  return <div ref={box} className="prompt-mirror" aria-hidden="true" />;
}

function applyAppearance(term: Terminal): void {
  const tokens = currentTokens();
  if (!tokens) return;
  const fontFamily = getSetting<string>("terminal.fontFamily") || tokens.fonts.terminal;
  const fontSize = getSetting<number>("terminal.fontSize") || tokens.sizes.terminal;
  // xterm.js wirft bei Zeilenhöhe < 1 einen Fehler
  const lineHeight = Math.max(1, getSetting<number>("terminal.lineHeight") || tokens.lineHeight.terminal);
  term.options.theme = xtermTheme(tokens, currentBase(), {
    bg: getSetting<string>("tmux.selectionBg"),
    fg: getSetting<string>("tmux.selectionFg"),
  });
  term.options.fontFamily = fontFamily;
  term.options.fontSize = fontSize;
  term.options.lineHeight = lineHeight;
  term.options.cursorStyle = getSetting<"block" | "underline" | "bar">("terminal.cursorStyle");
  term.options.cursorBlink = getSetting<boolean>("terminal.cursorBlink");
  term.options.scrollback = getSetting<number>("terminal.scrollback");
}

export function TerminalView({ sessionId, onState, onTitle, onFocusTerminal, promptMirror = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ConnState>({ kind: "verbinde" });
  const [dropping, setDropping] = useState(false);
  const termRef = useRef<Terminal | null>(null);
  const onTitleRef = useRef(onTitle);
  const fitRef = useRef<() => void>(() => {});
  const copyTmuxRef = useRef<() => void>(() => {});
  const cancelTmuxRef = useRef<() => void>(() => {});
  // Kopieren über ClipboardItem: Der Inhalt kommt erst per OSC 52 von tmux, das Schreiben muss aber
  // (v. a. auf dem iPhone) im Tipp selbst beginnen. Der OSC-52-Handler löst dieses Versprechen ein.
  const pendingCopyRef = useRef<((text: string) => void) | null>(null);
  // Markieren per Finger: Leiste „Kopieren“ zeigen; langes Drücken öffnet dabei nicht das Kontextmenü
  const [touchSel, setTouchSelState] = useState(false);
  // Finger-Markierung laut tmux (feste Stellen im Verlauf, siehe SelInfo); daraus die Anfasser
  const [handles, setHandles] = useState<SelInfo | null>(null);
  const setTouchSel = useCallback((on: boolean) => {
    setTouchSelState(on);
    if (!on) setHandles(null);
  }, []);
  const hostRef = useRef<HTMLDivElement>(null);
  const selectRef = useRef<(fixed: SelPoint, moving: SelPoint, scroll?: number) => void>(() => {});
  const rowsRef = useRef(24);
  // Ziehen eines Anfassers: festes Ende (bleibt, auch wenn Anfang und Ende dabei die Rollen tauschen) und Blätter-Takt am Rand
  const dragFixedRef = useRef<{ x: number; y: number } | null>(null);
  const edgeTimerRef = useRef(0);
  const cellAtRef = useRef<(x: number, y: number, boundary?: boolean, raw?: boolean) => Cell>(() => ({ c: 1, r: 1 }));
  const cellPosRef = useRef<(p: Cell) => { x: number; y: number; ch: number }>(() => ({ x: 0, y: 0, ch: 16 }));
  const suppressMenuUntil = useRef(0);
  onTitleRef.current = onTitle;
  const settings = useAppState((s) => s.bundle?.settings);
  const [mirror, setMirror] = useState<string[] | null>(null);
  const mirrorOnRef = useRef(promptMirror);
  mirrorOnRef.current = promptMirror;

  useEffect(() => {
    onState?.(state);
  }, [state, onState]);

  // Einstellungen live übernehmen
  useEffect(() => {
    if (termRef.current) {
      applyAppearance(termRef.current);
      window.requestAnimationFrame(() => fitRef.current());
    }
  }, [settings]);

  useEffect(() => {
    const el = host.current!;
    const term = new Terminal({ allowProposedApi: true, convertEol: false, macOptionIsMeta: true });
    termRef.current = term;
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new Unicode11Addon());
    // Zeitpunkt der letzten Eingabe in diesem Terminal (für OSC 52, siehe unten)
    let lastUserInput = 0;
    // Markiermodus von tmux (nach Kopieren, Mausrad oder Wischen am Handy): Er gilt für die Sitzung, nicht
    // für ein Gerät. Wer am Handy hochgewischt hat, hinterlässt ihn auch am PC, und tmux würde dort das
    // Getippte als Befehle des Modus schlucken (bisher half nur Escape). Darum beendet jede Eingabe ihn
    // zuerst (Taste User0 aus tmux.conf; außerhalb des Modus verschluckt tmux sie).
    // Ausgenommen: Maus (Rad und Markieren bleiben im Modus), Fokusmeldungen, Escape und Bild auf/ab,
    // die im Modus weiter wie gewohnt wirken (Escape beendet ihn, ohne die KI zu unterbrechen).
    const LEAVE_COPY_MODE = "\x1b[9999~";
    const KEEPS_COPY_MODE = new Set(["\x1b", "\x1b[I", "\x1b[O", "\x1b[5~", "\x1b[6~"]);
    // Markieren kopiert nichts. Strg+C geht als User1 an tmux: Mit Markierung kopiert tmux sie (OSC 52, siehe
    // unten) und beendet den Markiermodus, ohne Markierung kommt Strg+C wie gewohnt beim Programm an.
    // User2 (Kontextmenü, Strg+Umschalt+C) kopiert nur und lässt Markierung und Modus stehen.
    const CTRL_C = "\x1b[9998~";
    const COPY_SELECTION = "\x1b[9997~";
    // Automatische Antworten von xterm.js auf Abfragen von tmux (beim Verbinden: Geräteerkennung DA1/DA2,
    // Farben OSC 10/11; dazu Cursorposition, Modusabfragen, DCS). Das sind keine Eingaben: Mit vorangestelltem
    // User0 reichte tmux die Taste an die Sitzung weiter, und eine gerade startende Shell zeigte "^[[9999~".
    const isTerminalReport = (data: string) =>
      /^\x1b\[[?>=]?[\d;]*[cnR]$/.test(data) || /^\x1b\[\?[\d;]*\$y$/.test(data) || /^\x1b\[\?\d*u$/.test(data) || data.startsWith("\x1b]") || data.startsWith("\x1bP");
    const leavingCopyMode = (data: string) =>
      data === "\x03"
        ? CTRL_C
        : data.startsWith("\x1b[<") || data.startsWith("\x1b[M") || KEEPS_COPY_MODE.has(data) || isTerminalReport(data)
          ? data
          : LEAVE_COPY_MODE + data;
    copyTmuxRef.current = () => {
      lastUserInput = Date.now();
      if (ws?.readyState === WebSocket.OPEN) ws.send(encoder.encode(COPY_SELECTION));
    };
    cancelTmuxRef.current = () => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(encoder.encode(LEAVE_COPY_MODE));
    };
    // Markieren mit der Maus kann länger dauern (Ziehen an den Rand blättert weiter) und außerhalb
    // des Terminals enden: Loslassen darum am ganzen Fenster erkennen, solange im Terminal gedrückt wurde.
    let pressed = false;
    const onPointerDown = () => {
      pressed = true;
      lastUserInput = Date.now();
    };
    const onWindowPointerUp = () => {
      if (!pressed) return;
      pressed = false;
      lastUserInput = Date.now();
    };
    el.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("pointerup", onWindowPointerUp, { capture: true });
    window.addEventListener("mouseup", onWindowPointerUp, { capture: true });
    el.addEventListener(
      "keydown",
      () => {
        lastUserInput = Date.now();
        claimThrottled(); // wer tippt, benutzt dieses Panel (auch am Handy)
      },
      { capture: true },
    );
    term.unicode.activeVersion = "11";
    term.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri, "_blank", "noopener,noreferrer")));
    // Dateipfade (z. B. erzeugte Bilder) → Vorschau-Popup; wird mit dem Terminal entsorgt
    registerFileLinks(term, sessionId);
    // OSC 52 (Kopierbefehl von tmux bzw. Programmen wie Claude Code) → Zwischenablage des Browsers.
    // Eigener Handler, weil tmux die Zielangabe leer lässt ("52;;…"), was das Zusatzmodul verwirft.
    // Lese-Anfragen ("?") werden aus Sicherheitsgründen nie beantwortet.
    // Schreiben nur kurz nach einer Eingabe in diesem Terminal (Taste, Maus): Kopieren löst immer der
    // Mensch aus. Sonst könnte beliebige Ausgabe (Datei, Commit-Nachricht, KI) still die Zwischenablage
    // mit einem Befehl füllen, der später woanders eingefügt wird.
    term.parser.registerOscHandler(52, (data) => {
      const sep = data.indexOf(";");
      const payload = sep >= 0 ? data.slice(sep + 1) : data;
      if (!payload || payload === "?") return true;
      if (Date.now() - lastUserInput > 2500) {
        toast(t("Ein Programm im Terminal wollte ohne deine Eingabe die Zwischenablage setzen. Ignoriert."), "warn");
        return true;
      }
      try {
        const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
        const text = new TextDecoder().decode(bytes);
        if (text && pendingCopyRef.current) {
          pendingCopyRef.current(text);
          pendingCopyRef.current = null;
        } else if (text) {
          if (!navigator.clipboard) toast(t("Zwischenablage nicht erreichbar (nur über HTTPS)."), "error");
          else
            navigator.clipboard.writeText(text).then(
              () => toast(t("Kopiert ({n} Zeichen)", { n: text.length }), "ok"),
              () => toast(t("Kopieren fehlgeschlagen: Der Browser hat die Zwischenablage gesperrt (Fenster muss den Fokus haben)."), "error"),
            );
        }
      } catch {
        /* ungültige Daten ignorieren */
      }
      return true;
    });
    applyAppearance(term);
    term.open(el);
    // WebGL zeichnet jedes Zeichen exakt in sein Raster. Der DOM-Renderer setzt Text mit letter-spacing,
    // das Firefox anders rundet: Die Zeile wird minimal breiter als gemessen und am rechten Rand abgeschnitten.
    // Ohne WebGL oder nach Verlust des Kontexts (z. B. GPU-Neustart) bleibt der DOM-Renderer.
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => webgl.dispose());
      term.loadAddon(webgl);
    } catch {
      /* DOM-Renderer */
    }
    onFocusTerminal?.(() => term.focus());

    const encoder = new TextEncoder();
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let retryTimer: number | undefined;
    let countdown: number | undefined;
    let lastSize = { cols: 0, rows: 0 };

    const safeFit = () => {
      if (el.offsetWidth < 20 || el.offsetHeight < 20) return; // Panel unsichtbar
      // Eine Spalte Reserve: je nach Browser, Schrift und Scrollleiste würde sonst
      // die letzte Spalte um wenige Pixel angeschnitten.
      try {
        const dims = fit.proposeDimensions();
        if (!dims || !Number.isFinite(dims.cols) || !Number.isFinite(dims.rows)) return;
        const cols = Math.max(10, dims.cols - 1);
        const rows = Math.max(5, dims.rows);
        if (cols !== term.cols || rows !== term.rows) term.resize(cols, rows);
      } catch {
        return;
      }
      if (term.cols !== lastSize.cols || term.rows !== lastSize.rows) {
        lastSize = { cols: term.cols, rows: term.rows };
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
      }
    };

    fitRef.current = safeFit;

    const connect = () => {
      window.clearInterval(countdown);
      setState({ kind: "verbinde" });
      // Ein neu verbundener Client ist für tmux der zuletzt aktive und bestimmt die Fenstergröße.
      // Ein Gerät im Hintergrund (Handy in der Tasche, PC-Tab verdeckt) darf sie sich nicht beim
      // Wiederverbinden holen: Es verbindet sich erst, wenn die Seite wieder sichtbar ist (onVisible).
      if (document.visibilityState === "hidden") return;
      safeFit();
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const device = getState().bundle?.device?.id ?? "";
      const url = `${proto}//${location.host}/ws/term/${encodeURIComponent(sessionId)}?cols=${term.cols}&rows=${term.rows}&device=${encodeURIComponent(device)}`;
      const sock = new WebSocket(url);
      sock.binaryType = "arraybuffer";
      ws = sock;
      sock.onopen = () => {
        retry = 0;
        lastSize = { cols: term.cols, rows: term.rows };
        setState({ kind: "verbunden" });
        // Neu verbunden hängt der Client mit ignore-size an; das Panel im aktiven Fenster holt sich die Größe gleich
        if (document.hasFocus()) window.setTimeout(claimSize, 100);
      };
      sock.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          term.write(new Uint8Array(ev.data));
          return;
        }
        try {
          const msg = JSON.parse(String(ev.data)) as TermServerMsg;
          if (msg.type === "sel") {
            const { type: _t, ...info } = msg;
            setHandles(info.mode && info.present ? info : null);
            if (!info.mode) setTouchSel(false);
            return;
          }
          if (msg.type === "error") setState({ kind: "beendet", message: msg.message });
          if (msg.type === "exit") setState({ kind: "beendet", message: msg.reason });
        } catch {
          /* ignorieren */
        }
      };
      sock.onclose = (ev) => {
        if (ws !== sock || stopped) return;
        if (ev.code === 4000 || ev.code === 4004) {
          setState((s) => (s.kind === "beendet" ? s : { kind: "beendet", message: t("Sitzung beendet") }));
          return;
        }
        if (ev.code === 4001) {
          setState({ kind: "beendet", message: t("Abgemeldet") });
          return;
        }
        const max = getSetting<number>("terminal.reconnectMaxSeconds") * 1000;
        const delay = Math.min(max, 1000 * 2 ** retry++);
        let left = Math.round(delay / 1000);
        setState({ kind: "getrennt", retryIn: left });
        countdown = window.setInterval(() => {
          left = Math.max(0, left - 1);
          setState({ kind: "getrennt", retryIn: left });
        }, 1000);
        retryTimer = window.setTimeout(connect, delay);
      };
    };

    const reconnectNow = () => {
      if (stopped || ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) return;
      window.clearTimeout(retryTimer);
      retry = 0;
      connect();
    };

    term.onData((data) => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      if (!data.startsWith("\x1b[<") && !data.startsWith("\x1b[M")) {
        setTouchSel(false);
        // Bild auf blättert weiter zurück, alles andere (Tippen) beendet das Blättern
        if (data === "\x1b[5~") kickMirror();
        else if (!KEEPS_COPY_MODE.has(data) && !isTerminalReport(data)) setMirror(null);
      }
      ws.send(encoder.encode(leavingCopyMode(data)));
    });
    // Andere Teile der Oberfläche (Bilder, Anhänge-Panel) schreiben über diese Funktion
    const unregister = registerWriter(sessionId, (text) => {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      // wie Tastatureingaben: ^C aus der Zusatzleiste kopiert eine Markierung, sonst Abbruch
      if (text === "\x03") lastUserInput = Date.now();
      ws.send(encoder.encode(leavingCopyMode(text)));
      setTouchSel(false);
      term.focus();
      return true;
    });
    term.textarea?.addEventListener("focus", () => setLastActiveSession(sessionId));
    setLastActiveSession(sessionId);

    // Einfügen: Enthält die Zwischenablage nur ein Bild (z. B. nach Win+Umschalt+S),
    // wird es hochgeladen und der Pfad eingefügt; Text wird normal eingefügt.
    const onPaste = (e: ClipboardEvent) => {
      const dt = e.clipboardData;
      if (!dt || dt.types.includes("text/plain")) return;
      const files = [...dt.items].filter((i) => i.kind === "file" && i.type.startsWith("image/")).map((i) => i.getAsFile()).filter((f): f is File => !!f);
      if (files.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      void uploadImages(sessionId, files, "screenshot");
    };
    el.addEventListener("paste", onPaste, true);

    // Strg+Mausrad: Schriftgröße des Terminals statt Zoom der ganzen Seite
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return;
      e.preventDefault();
      e.stopPropagation();
      changeTerminalFont(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false, capture: true });

    // Claudes Eingabekasten und Statuszeile beim Blättern unten festhalten: Nach dem Hochscrollen (Mausrad,
    // Wischen am Handy, Bild auf) fragt das Terminal den unteren Block des echten Bildschirms ab, solange tmux im
    // Markiermodus ist, und zeigt ihn als Kopie (PromptMirror). Zurück am Ende endet der Modus, die Kopie verschwindet.
    let mirrorTimer: number | undefined;
    let mirrorBusy = false;
    const pollMirror = async () => {
      mirrorTimer = undefined;
      if (stopped || mirrorBusy) return;
      mirrorBusy = true;
      let again = false;
      try {
        const r = await api.promptMirror(sessionId);
        if (stopped) return;
        setMirror(r.inMode && r.lines.length ? r.lines : null);
        again = r.inMode;
      } catch {
        if (!stopped) setMirror(null);
      } finally {
        mirrorBusy = false;
      }
      if (again && !stopped && mirrorOnRef.current) mirrorTimer = window.setTimeout(() => void pollMirror(), 700);
    };
    function kickMirror(): void {
      if (!mirrorOnRef.current || mirrorTimer !== undefined || mirrorBusy) return;
      mirrorTimer = window.setTimeout(() => void pollMirror(), 150);
    }
    const onScrollWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && e.deltaY < 0) kickMirror();
    };
    el.addEventListener("wheel", onScrollWheel, { passive: true, capture: true });

    // Wischen am Handy: Touch hat kein Mausrad. Den Verlauf hält tmux, xterm sieht nur den
    // Bildschirm. Darum wird Wischen in Mausrad-Ereignisse übersetzt, die xterm wie am PC an
    // tmux meldet (Mausmodus) bzw. selbst scrollt. Antippen (Tastatur öffnen) bleibt unberührt.
    // Markieren per Finger (wie sonst am Handy): Langes Drücken (0,4 s ohne Bewegung) markiert das Wort unter
    // dem Finger; weiterziehen ohne Loslassen vergrößert die Markierung. Danach stehen an Anfang und Ende Anfasser
    // (siehe unten im JSX), und die Leiste „Kopieren / Fertig“ erscheint. Gesetzt wird die Markierung vom Server
    // per tmux-Befehl an festen Stellen im Verlauf (sel-set): Sie bleibt beim Blättern erhalten, ein Ende darf
    // außerhalb der Ansicht liegen, und ein Anfasser am Rand blättert weiter. b ist die Grenze hinter dem letzten Zeichen.
    let touchY: number | null = null;
    let touchX = 0;
    let moved = false;
    let acc = 0;
    let pressTimer: number | undefined;
    let selecting = false;
    let word: { a: Cell; b: Cell } | null = null;
    let lastKey = "";
    let infoTimer: number | undefined;
    const screenRect = () => ((term.element?.querySelector(".xterm-screen") as HTMLElement | null) ?? el).getBoundingClientRect();
    // Zelle unter dem Punkt (Spalte/Zeile ab 1); boundary: nächste Grenze zwischen zwei Zeichen (für Anfasser).
    // raw: Zeile ohne Begrenzung (0 oder kleiner = über dem Terminal, > rows = darunter)
    const cellAt = (x: number, y: number, boundary = false, raw = false): Cell => {
      const r = screenRect();
      const fx = (x - r.left) / (r.width / term.cols);
      const c = boundary ? Math.min(term.cols + 1, Math.max(1, Math.round(fx) + 1)) : Math.min(term.cols, Math.max(1, Math.floor(fx) + 1));
      const fr = Math.floor((y - r.top) / (r.height / term.rows)) + 1;
      return { c, r: raw ? fr : Math.min(term.rows, Math.max(1, fr)) };
    };
    cellAtRef.current = cellAt;
    cellPosRef.current = (p: Cell) => {
      const r = screenRect();
      const h = hostRef.current?.getBoundingClientRect();
      const cw = r.width / term.cols;
      const ch = r.height / term.rows;
      return { x: r.left - (h?.left ?? 0) + (p.c - 1) * cw, y: r.top - (h?.top ?? 0) + p.r * ch, ch };
    };
    const wordAt = (p: Cell): { a: Cell; b: Cell } => {
      const buf = term.buffer.active;
      const line = buf.getLine(buf.viewportY + p.r - 1)?.translateToString(false) ?? "";
      const isWord = (ch: string | undefined) => !!ch && /[^\s"'`()[\]{}<>,;|]/.test(ch);
      let s0 = p.c - 1;
      let e0 = p.c - 1;
      if (!isWord(line[s0])) return { a: p, b: { c: p.c + 1, r: p.r } };
      while (s0 > 0 && isWord(line[s0 - 1])) s0--;
      while (e0 < line.length - 1 && isWord(line[e0 + 1])) e0++;
      return { a: { c: s0 + 1, r: p.r }, b: { c: e0 + 2, r: p.r } };
    };
    // Markierung von fixed bis moving (Reihenfolge egal) setzen lassen; die Antwort (sel) setzt die Anfasser
    selectRef.current = (fixed: SelPoint, moving: SelPoint, scroll?: number) => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      const key = JSON.stringify([fixed, moving]);
      if (key === lastKey && !scroll) return;
      lastKey = key;
      lastUserInput = Date.now();
      ws.send(JSON.stringify({ type: "sel-set", a: fixed, b: moving, ...(scroll ? { scroll } : {}) }));
    };
    rowsRef.current = term.rows;
    term.onResize(({ rows }) => (rowsRef.current = rows));
    // nach dem Blättern Lage der Markierung neu holen (Anfasser wandern mit)
    const refreshSel = () => {
      window.clearTimeout(infoTimer);
      infoTimer = window.setTimeout(() => {
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "sel-info" }));
      }, 120);
    };
    const onTouchStart = (e: TouchEvent) => {
      window.clearTimeout(pressTimer);
      selecting = false;
      if (e.touches.length !== 1) return void (touchY = null);
      touchY = e.touches[0]!.clientY;
      touchX = e.touches[0]!.clientX;
      const startY = touchY;
      moved = false;
      acc = 0;
      // Ohne Mausmodus (tmux-Maus aus) markiert tmux nicht; dann bleibt „Als Text anzeigen“
      if (term.modes.mouseTrackingMode === "none") return;
      pressTimer = window.setTimeout(() => {
        if (moved || touchY === null) return;
        selecting = true;
        suppressMenuUntil.current = Date.now() + 60_000;
        word = wordAt(cellAt(touchX, startY));
        lastKey = "";
        selectRef.current({ screen: word.a }, { screen: word.b });
        setTouchSel(true);
        navigator.vibrate?.(15);
      }, 400);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (selecting) {
        e.preventDefault();
        const touch = e.touches[0];
        if (!touch || !word) return;
        const p = cellAt(touch.clientX, touch.clientY);
        // vor dem Wort: Anfang wandert, Ende bleibt; sonst Ende hinter das Zeichen unter dem Finger (mind. Wortende)
        if (before(p, word.a)) selectRef.current({ screen: word.b }, { screen: p });
        else {
          const end = { c: p.c + 1, r: p.r };
          selectRef.current({ screen: word.a }, { screen: before(end, word.b) ? word.b : end });
        }
        return;
      }
      if (touchY === null || e.touches.length !== 1) return;
      const touch = e.touches[0]!;
      const dy = touchY - touch.clientY; // Finger nach oben = weiter nach unten (neuer)
      touchY = touch.clientY;
      acc += dy;
      if (!moved && Math.abs(acc) < 8) return;
      moved = true;
      window.clearTimeout(pressTimer);
      refreshSel(); // Anfasser wandern mit (Markierung bleibt in tmux erhalten)
      e.preventDefault();
      const lineH = Math.max(8, el.clientHeight / Math.max(1, term.rows));
      const step = term.modes.mouseTrackingMode === "none" ? lineH : lineH * 1.5;
      const target = term.element?.querySelector(".xterm-screen") ?? term.element;
      while (Math.abs(acc) >= step) {
        const dir = acc > 0 ? 1 : -1;
        acc -= dir * step;
        if (term.modes.mouseTrackingMode === "none") term.scrollLines(dir);
        else target?.dispatchEvent(new WheelEvent("wheel", { deltaY: dir * 100, deltaMode: 0, clientX: touchX, clientY: touch.clientY, bubbles: true, cancelable: true }));
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      touchY = null;
      window.clearTimeout(pressTimer);
      if (!selecting) return;
      selecting = false;
      suppressMenuUntil.current = Date.now() + 800;
      if (e.type === "touchend") e.preventDefault(); // kein nachgeschobener Klick
    };
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", onTouchEnd);
    // Sofortige Vorschau, bevor die Einstellung gespeichert ist
    const onFont = (e: Event) => {
      term.options.fontSize = (e as CustomEvent<number>).detail;
      window.requestAnimationFrame(safeFit);
    };
    window.addEventListener("agentdeck:terminal-font", onFont);
    term.onBinary((data) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(Uint8Array.from(data, (c) => c.charCodeAt(0)));
    });
    // Titel des Programms (OSC 0/2), z. B. der Sitzungsname von Claude Code
    term.onTitleChange((title) => onTitleRef.current?.(title));
    term.onSelectionChange(() => {
      if (getSetting<boolean>("terminal.copyOnSelect") && term.hasSelection()) {
        void navigator.clipboard?.writeText(term.getSelection()).catch(() => {});
      }
    });

    // Strg+Umschalt+C kopiert; Strg+C kopiert, wenn etwas markiert ist (sonst Abbruch wie gewohnt).
    // Markierungen von xterm (z. B. mit Umschalt) kopiert der Browser selbst, die von tmux kopiert tmux.
    // Strg+(Umschalt+)V überlässt das Einfügen dem Browser
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const key = e.key.toLowerCase();
      if (e.ctrlKey && e.shiftKey && !e.altKey && key === "c") {
        if (term.hasSelection()) void navigator.clipboard?.writeText(term.getSelection());
        else copyTmuxRef.current();
        e.preventDefault();
        return false;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && key === "c") {
        if (term.hasSelection()) {
          void navigator.clipboard?.writeText(term.getSelection());
          term.clearSelection();
          toast("In die Zwischenablage kopiert", "ok");
          e.preventDefault();
          return false;
        }
      }
      if (e.ctrlKey && !e.altKey && key === "v" && (e.shiftKey || getSetting<boolean>("terminal.ctrlVPaste"))) return false;
      return true;
    });

    // Ist dieselbe Sitzung an mehreren Stellen offen (PC, Handy, weitere Panels), bestimmt genau ein Client die
    // Fenstergröße: der, der sie zuletzt beansprucht hat. Alle hängen mit ignore-size an (server/src/terminals/
    // manager.ts), sonst schrumpfte das Fenster z. B. auf 80×24, wenn sich ein verstecktes Panel neu verbindet,
    // und rechts davon ginge kein Markieren mehr. Beansprucht wird, sobald die Ansicht benutzt wird:
    // Panel sichtbar, Fenster aktiv, Maus darüber, Klick, Berührung, Tippen, neu verbunden mit Fokus.
    let shown = false;
    let lastClaim = 0;
    const claimSize = () => {
      if (ws?.readyState !== WebSocket.OPEN || document.visibilityState !== "visible" || el.offsetWidth < 20 || el.offsetHeight < 20) return;
      lastClaim = Date.now();
      ws.send(JSON.stringify({ type: "claim" }));
    };
    // Nur echte Bewegung zählt: Browser melden auch ohne Bewegung Mausereignisse (z. B. beim Scrollen
    // unter dem stehenden Zeiger), und ein PC mit dem Zeiger über dem Terminal soll dem Handy nichts wegnehmen.
    const claimThrottled = () => {
      if (Date.now() - lastClaim > 1000) claimSize();
    };
    const claimSoon = (e: PointerEvent) => {
      if (e.movementX || e.movementY) claimThrottled();
    };
    el.addEventListener("pointermove", claimSoon, { passive: true });
    el.addEventListener("pointerdown", claimSize, { capture: true });
    el.addEventListener("touchstart", claimSize, { passive: true, capture: true });
    window.addEventListener("focus", claimSize);
    const ro = new ResizeObserver(() => {
      window.requestAnimationFrame(safeFit);
      const now = el.offsetWidth >= 20 && el.offsetHeight >= 20;
      if (now && !shown) window.setTimeout(claimSize, 150); // nach dem Anpassen der Größe
      shown = now;
    });
    ro.observe(el);
    const onTheme = () => applyAppearance(term);
    window.addEventListener("agentdeck:theme", onTheme);
    window.addEventListener("online", reconnectNow);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      reconnectNow();
      claimSize();
    };
    document.addEventListener("visibilitychange", onVisible);

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      window.clearTimeout(infoTimer);
      window.clearInterval(countdown);
      ro.disconnect();
      window.removeEventListener("agentdeck:theme", onTheme);
      window.removeEventListener("online", reconnectNow);
      document.removeEventListener("visibilitychange", onVisible);
      el.removeEventListener("pointermove", claimSoon);
      el.removeEventListener("pointerdown", claimSize, true);
      el.removeEventListener("touchstart", claimSize, true);
      window.removeEventListener("focus", claimSize);
      unregister();
      el.removeEventListener("paste", onPaste, true);
      el.removeEventListener("wheel", onWheel, true);
      el.removeEventListener("wheel", onScrollWheel, true);
      window.clearTimeout(mirrorTimer);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("agentdeck:terminal-font", onFont);
      window.removeEventListener("pointerup", onWindowPointerUp, true);
      window.removeEventListener("mouseup", onWindowPointerUp, true);
      ws?.close(1000); // nur trennen; die Sitzung läuft weiter
      term.dispose();
      termRef.current = null;
    };
  }, [sessionId, onFocusTerminal]);

  // Links im sichtbaren Bereich und Verlauf finden, auch wenn sie über mehrere Zeilen umbrochen sind
  const findLinks = (): string[] => {
    const xt = termRef.current;
    if (!xt) return [];
    const buf = xt.buffer.active;
    // Logische Zeilen; full = letzte Bildschirmzeile reichte bis an den rechten Rand
    const lines: { text: string; full: boolean }[] = [];
    let current = "";
    let lastRow = "";
    for (let y = Math.max(0, buf.length - 400); y < buf.length; y++) {
      const line = buf.getLine(y);
      if (!line) continue;
      if (!line.isWrapped && current) {
        lines.push({ text: current, full: lastRow.trimEnd().length >= xt.cols - 1 });
        current = "";
      }
      lastRow = line.translateToString(false);
      current += line.translateToString(true);
    }
    if (current) lines.push({ text: current, full: lastRow.trimEnd().length >= xt.cols - 1 });
    // Programme wie Claude brechen lange Links selbst um (harter Zeilenumbruch am Rand):
    // Folgezeile nur anhängen, wenn die vorige bis zum Rand reicht und die Folgezeile wie ein Link-Rest aussieht.
    const joined: { text: string; full: boolean }[] = [];
    for (const l of lines) {
      const prev = joined[joined.length - 1];
      const rest = l.text.trim();
      if (prev && prev.full && /https?:\/\/\S+$/.test(prev.text.trimEnd()) && /^[A-Za-z0-9%&=._~+\/?#:;,\-\[\]]+$/.test(rest)) {
        joined[joined.length - 1] = { text: prev.text.trimEnd() + rest, full: l.full };
      } else joined.push(l);
    }
    const found = new Set<string>();
    for (const { text: l } of joined) for (const m of l.matchAll(/https?:\/\/[^\s"'<>]+/g)) found.add(m[0].replace(/[).,;\]]+$/, ""));
    return [...found].slice(-5).reverse();
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("In die Zwischenablage kopiert", "ok");
    } catch {
      toast(t("Zwischenablage nicht erreichbar (nur über HTTPS und mit Fokus auf der Seite)."), "error");
    }
  };

  // Markierung in tmux kopieren (Leiste am Handy, Kontextmenü): tmux schickt den Text per OSC 52 zurück
  const copyTmuxSelection = async () => {
    let timer = 0;
    const wait = new Promise<string>((resolve, reject) => {
      pendingCopyRef.current = resolve;
      timer = window.setTimeout(() => {
        if (pendingCopyRef.current === resolve) pendingCopyRef.current = null;
        reject(new Error(t("Keine Markierung gefunden.")));
      }, 3000);
    });
    wait.catch(() => {});
    copyTmuxRef.current();
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": wait.then((txt) => new Blob([txt], { type: "text/plain" })) })]);
      } else {
        await navigator.clipboard.writeText(await wait);
      }
      toast(t("Kopiert ({n} Zeichen)", { n: (await wait).length }), "ok");
      if (touchSel) cancelTmuxRef.current(); // wie am Handy üblich: nach dem Kopieren ist die Markierung weg
      setTouchSel(false);
    } catch (err) {
      toast(t("Kopieren fehlgeschlagen: {fehler} Alternativ „Als Text anzeigen“ (Knopf „Text“).", { fehler: (err as Error).message }), "error");
    } finally {
      window.clearTimeout(timer);
    }
  };

  const copy = () => {
    const xt = termRef.current;
    if (xt?.hasSelection()) void navigator.clipboard?.writeText(xt.getSelection());
    else void copyTmuxSelection(); // Markierung in tmux
  };
  // Einfügen aus dem Menü braucht die Leseberechtigung des Browsers (Strg+V nicht).
  // Ohne dauerhafte Erlaubnis fragt der Browser jedes Mal nach („Einfügen“ ein zweites Mal klicken).
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) termRef.current?.paste(text);
      else toast(t("Die Zwischenablage enthält keinen Text. Bilder bitte mit Strg+V einfügen."), "warn");
    } catch {
      toast(
        t("Der Browser hat das Lesen der Zwischenablage nicht erlaubt. Strg+V geht immer. Dauerhaft erlauben: Schloss-Symbol links in der Adresszeile → Website-Einstellungen → Zwischenablage → Zulassen."),
        "warn",
      );
    }
  };

  return (
    <div
      ref={hostRef}
      className="terminal-host"
      data-terminal
      onContextMenu={(e) => {
        e.preventDefault();
        // Langes Drücken am Handy markiert gerade (siehe Touch-Behandlung): kein Menü dazwischen
        if (Date.now() < suppressMenuUntil.current) return;
        // Gemeinsames Kontextmenü: liegt über allen Panels und bleibt im Fenster
        const xt = termRef.current;
        showContextMenu({
          x: e.clientX,
          y: e.clientY,
          items: [
            ...findLinks().map((url) => ({ id: `link:${url}`, label: t("Link kopieren: {url}", { url: url.length > 48 ? `${url.slice(0, 45)}…` : url }), hint: url, run: () => void copyText(url) })),
            ...(findLinks().length ? (["-"] as const) : []),
            { id: "copy", label: t("Markierung kopieren (Strg+C)"), run: () => (copy(), xt?.focus()) },
            { id: "paste", label: t("Einfügen (Strg+Umschalt+V)"), run: () => void paste().then(() => xt?.focus()) },
            { id: "all", label: t("Alles auswählen"), run: () => xt?.selectAll() },
            { id: "text", label: t("Als Text anzeigen (mit Verlauf, zum Markieren am Handy)"), run: () => openTerminalText(sessionId) },
            "-",
            { id: "clear", label: t("Puffer leeren"), run: () => (xt?.clear(), xt?.focus()) },
            "-",
            { id: "bug", label: t("Fehler melden …"), run: () => openBugReport() },
          ],
        });
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files") && !e.dataTransfer.types.includes(FILE_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        // Aus der Galerie gezogen: liegt schon auf dem Server, nur den Pfad einfügen
        const internal = readFileDrag(e.dataTransfer);
        if (internal) {
          e.preventDefault();
          setDropping(false);
          void insertFileIntoSession(sessionId, internal.ref, internal.isDir).then(() => termRef.current?.focus());
          return;
        }
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(false);
        // Ordner vom PC lassen sich nicht hochladen (nur einzelne Dateien)
        const items = [...e.dataTransfer.items];
        const folders = items.filter((it) => it.kind === "file" && it.webkitGetAsEntry?.()?.isDirectory).length;
        if (folders) toast(tn(folders, "Ordner lassen sich nicht ins Terminal ziehen, nur Dateien.", "{n} Ordner übersprungen: nur Dateien lassen sich ins Terminal ziehen."), "warn");
        const files = items
          .filter((it) => it.kind === "file" && !it.webkitGetAsEntry?.()?.isDirectory)
          .map((it) => it.getAsFile())
          .filter((f): f is File => f !== null);
        void uploadImages(sessionId, files.length || folders ? files : [...e.dataTransfer.files], "bild");
      }}
    >
      <div ref={host} className="terminal-xterm" />
      {mirror && promptMirror && termRef.current && <PromptMirror lines={mirror} main={termRef.current} />}
      {handles &&
        (["a", "b"] as const).map((which) => {
          // Lage auf dem Bildschirm: oberste sichtbare Verlaufszeile ist hs - oy
          const pt = handles[which];
          const row = pt.y - (handles.hs - handles.oy) + 1;
          if (row < 1 || row > rowsRef.current) return null; // gerade außerhalb der Ansicht
          const pos = cellPosRef.current({ c: pt.x + 1, r: row });
          const other = handles[which === "a" ? "b" : "a"];
          const stop = () => {
            window.clearInterval(edgeTimerRef.current);
            dragFixedRef.current = null;
          };
          const move = (e: React.TouchEvent) => {
            const touch = e.touches[0];
            const fixed = dragFixedRef.current;
            if (!touch || !fixed) return;
            // Der Anfasser hängt unter der Zeile; gemeint ist die Zeile darüber
            const p = cellAtRef.current(touch.clientX, touch.clientY - pos.ch, true, true);
            window.clearInterval(edgeTimerRef.current);
            const rows = rowsRef.current;
            if (p.r < 1 || p.r > rows) {
              // am Rand: weiterblättern, solange der Finger dort bleibt
              const dir = p.r < 1 ? -1 : 1;
              const edge = { screen: { c: p.c, r: dir < 0 ? 1 : rows } };
              const step = () => selectRef.current({ abs: fixed }, edge, dir);
              step();
              edgeTimerRef.current = window.setInterval(step, 90);
              return;
            }
            selectRef.current({ abs: fixed }, { screen: p });
          };
          return (
            <div
              key={which}
              className={`terminal-handle ${which === "a" ? "start" : "end"}`}
              style={{ left: pos.x, top: pos.y }}
              onTouchStart={(e) => {
                e.stopPropagation();
                dragFixedRef.current = other;
              }}
              onTouchMove={move}
              onTouchEnd={stop}
              onTouchCancel={stop}
            />
          );
        })}
      {touchSel && (
        <div className="terminal-touch-bar" onTouchStart={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => void copyTmuxSelection()}>
            {t("Kopieren")}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              cancelTmuxRef.current();
              setTouchSel(false);
            }}
          >
            {t("Fertig")}
          </button>
        </div>
      )}
      {dropping && <div className="drop-zone">{t("Datei hier ablegen (vom PC, aus dem Explorer oder der Galerie): Pfad wird ins Terminal eingefügt")}</div>}
    </div>
  );
}
