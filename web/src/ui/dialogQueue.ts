// Warteschlange für Dialoge (ohne React, damit testbar: node --test tools/dialog-queue-test.ts).
// Kommt ein Dialog, während ein anderer offen ist, wartet er, bis der erste beantwortet ist.
// Früher ersetzte er den offenen: dessen Promise kam nie zurück, und ein Klick bestätigte den falschen Dialog.
export class DialogQueue<T> {
  private current: T | null = null;
  private readonly waiting: T[] = [];
  private readonly listeners = new Set<() => void>();

  get shown(): T | null {
    return this.current;
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  // neuen Dialog anmelden: sofort zeigen oder hinten anstellen
  open(d: T): void {
    if (this.current) this.waiting.push(d);
    else this.show(d);
  }

  // gezeigter Dialog ist beantwortet: nächsten zeigen
  done(): void {
    this.show(this.waiting.shift() ?? null);
  }

  private show(d: T | null): void {
    this.current = d;
    for (const l of this.listeners) l();
  }
}
