// Untermenüs der Bereichsleiste: Die Einträge bleiben eine flache Liste; ein Eintrag
// mit „group“ gehört zum Untermenü mit dieser ID (keine Verschachtelung). Die
// Reihenfolge im Untermenü ist die Reihenfolge in der flachen Liste.
import type { ActivityItem } from "../../../shared/src/docs.ts";

export const itemKey = (i: ActivityItem) => `${i.kind}:${i.ref}`;

export function newGroupId(taken: ActivityItem[]): string {
  for (;;) {
    const id = `g-${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.some((i) => i.kind === "group" && i.ref === id)) return id;
  }
}

// Anzeige-Reihenfolge: oberste Ebene; nach jedem Untermenü seine Einträge
export function displayOrder(items: ActivityItem[]): { item: ActivityItem; depth: 0 | 1 }[] {
  const out: { item: ActivityItem; depth: 0 | 1 }[] = [];
  for (const it of items) {
    if (it.group) continue;
    out.push({ item: it, depth: 0 });
    if (it.kind === "group") for (const c of items) if (c.group === it.ref) out.push({ item: c, depth: 1 });
  }
  return out;
}

export const childrenOf = (items: ActivityItem[], groupId: string) => items.filter((i) => i.group === groupId);

function withGroup(it: ActivityItem, group: string | undefined): ActivityItem {
  const { group: _g, ...rest } = it;
  return group && it.kind !== "group" ? { ...rest, group } : rest;
}

// Zieht „dragKey“ auf „targetKey“:
// - Ziel ist ein Untermenü und das Gezogene kein Untermenü → hinein (ans Ende)
// - sonst vor das Ziel, mit dessen Zugehörigkeit (Untermenüs bleiben oben)
// targetKey null = ans Ende der obersten Ebene
export function dropOn(items: ActivityItem[], dragKey: string, targetKey: string | null): ActivityItem[] {
  const dragged = items.find((i) => itemKey(i) === dragKey);
  if (!dragged || dragKey === targetKey) return items;
  const rest = items.filter((i) => itemKey(i) !== dragKey);
  // ein Untermenü nimmt seine Einträge mit
  const moving = dragged.kind === "group" ? [dragged, ...rest.filter((i) => i.group === dragged.ref)] : [dragged];
  const others = rest.filter((i) => !moving.includes(i));
  if (targetKey === null) return [...others, ...moving.map((m, k) => (k === 0 ? withGroup(m, undefined) : m))];
  const target = others.find((i) => itemKey(i) === targetKey);
  if (!target) return items;
  if (target.kind === "group" && dragged.kind !== "group") {
    const kids = others.filter((i) => i.group === target.ref);
    const anchor = kids.length ? others.indexOf(kids[kids.length - 1]!) : others.indexOf(target);
    return [...others.slice(0, anchor + 1), withGroup(dragged, target.ref), ...others.slice(anchor + 1)];
  }
  // Untermenü auf einen Untereintrag: vor dessen Untermenü
  const anchorItem = dragged.kind === "group" && target.group ? others.find((i) => i.kind === "group" && i.ref === target.group) ?? target : target;
  const at = others.indexOf(anchorItem);
  const placed = moving.map((m, k) => (k === 0 ? withGroup(m, dragged.kind === "group" ? undefined : anchorItem.group) : m));
  return [...others.slice(0, at), ...placed, ...others.slice(at)];
}

// Ein Schritt nach oben/unten unter Geschwistern (gleiche Ebene bzw. gleiches Untermenü).
// Arbeitet auf Blöcken (Untermenü + seine Einträge), damit nichts in ein Nachbar-Untermenü rutscht.
export function moveSibling(items: ActivityItem[], key: string, dir: -1 | 1): ActivityItem[] {
  const it = items.find((i) => itemKey(i) === key);
  if (!it) return items;
  const top = items.filter((i) => !i.group);
  const kids = (g: string) => items.filter((i) => i.group === g);
  const swap = <T,>(list: T[], idx: number) => {
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= list.length) return null;
    const next = [...list];
    [next[idx], next[j]] = [next[j]!, next[idx]!];
    return next;
  };
  if (it.group) {
    const list = swap(kids(it.group), kids(it.group).indexOf(it));
    if (!list) return items;
    return top.flatMap((t) => (t.kind === "group" ? [t, ...(t.ref === it.group ? list : kids(t.ref))] : [t]));
  }
  const list = swap(top, top.indexOf(it));
  if (!list) return items;
  return list.flatMap((t) => (t.kind === "group" ? [t, ...kids(t.ref)] : [t]));
}

export function setGroup(items: ActivityItem[], key: string, group: string | undefined): ActivityItem[] {
  const it = items.find((i) => itemKey(i) === key);
  if (!it || it.kind === "group") return items;
  if (!group) return dropOn(items, key, null).map((i) => (itemKey(i) === key ? withGroup(i, undefined) : i));
  return dropOn(items, key, `group:${group}`);
}

// Untermenü auflösen: seine Einträge kommen an seine Stelle auf die oberste Ebene
export function removeGroup(items: ActivityItem[], groupId: string): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const i of items) {
    if (i.kind === "group" && i.ref === groupId) {
      for (const c of items) if (c.group === groupId) out.push(withGroup(c, undefined));
      continue;
    }
    if (i.group === groupId) continue;
    out.push(i);
  }
  return out;
}
