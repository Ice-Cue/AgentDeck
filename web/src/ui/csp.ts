// CSP-Nonce der jeweiligen Seite (Hauptfenster oder Pop-out-Fenster).
// Der Server setzt sie pro Aufruf in <meta name="csp-nonce">.
export function cspNonce(doc: Document = document): string | undefined {
  const value = doc.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
  return value && value !== "__CSP_NONCE__" ? value : undefined;
}

// Bibliotheken, die eigene <style>-Elemente anlegen (z. B. xterm.js), kennen keine Nonce.
// Neue <style>-Elemente erhalten deshalb beim Erzeugen die Nonce ihres Dokuments.
// Per HTML eingeschleuste <style>-Tags bleiben weiterhin blockiert.
export function installStyleNonce(): void {
  const original = Document.prototype.createElement;
  if ((original as { __agentdeck?: boolean }).__agentdeck) return;
  const patched = function (this: Document, tagName: string, options?: ElementCreationOptions) {
    const el = original.call(this, tagName, options);
    if (tagName.toLowerCase() === "style") {
      const n = cspNonce(this);
      if (n) el.setAttribute("nonce", n);
    }
    return el;
  } as typeof original;
  (patched as { __agentdeck?: boolean }).__agentdeck = true;
  Document.prototype.createElement = patched;
}
