// Bereichsleiste und Kopfzeile: Reihenfolge (Ziehen oder Pfeile), Sichtbarkeit, Untermenüs.
import { ArrowDown, ArrowUp, FolderPlus, GripVertical, RotateCcw, Trash2 } from "lucide-react";
import { type DragEvent, useMemo, useState } from "react";
import { ActivityBar, type ActivityItem } from "../../../../shared/src/docs.ts";
import defaults from "../../../../shared/defaults/ui.json";
import { t } from "../../../../shared/src/i18n.ts";
import { itemInfo } from "../../layout/ActivityBar.tsx";
import { displayOrder, dropOn, itemKey, moveSibling, newGroupId, removeGroup, setGroup } from "../../layout/activityGroups.ts";
import { STATUS_LABELS } from "../../layout/HeaderBar.tsx";
import { activityItemExpert, effectiveActivityBar, effectiveHeader, saveDeviceDoc, updateSettings, useAppState, useExpert, useSetting } from "../../state/store.ts";
import { orderedKeys } from "../../terminal/ExtraKeys.tsx";
import { confirmDialog, promptDialog } from "../../ui/dialogs.tsx";
import { GROUP_ICONS, iconFor } from "../../ui/icons.ts";

const END = "__ende";

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it!);
  return next;
}

// Ziehen in einer Liste: merkt den gezogenen Schlüssel und das Ziel unter dem Mauszeiger
function useDrag() {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const reset = () => {
    setDrag(null);
    setOver(null);
  };
  // Ziel (Zeile oder Ablagefläche)
  const target = (key: string, onDrop: (from: string, to: string) => void) => ({
    onDragOver: (e: DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      if (over !== key) setOver(key);
    },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (drag && drag !== key) onDrop(drag, key);
      reset();
    },
  });
  // ziehbare Zeile, die zugleich Ziel ist
  const row = (key: string, onDrop: (from: string, to: string) => void) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      setDrag(key);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
    },
    onDragEnd: reset,
    ...target(key, onDrop),
  });
  return { drag, over, row, target };
}

export function BarsEditor() {
  const bundle = useAppState((s) => s.bundle);
  const items = useMemo(() => effectiveActivityBar(bundle), [bundle]);
  const header = effectiveHeader(bundle);
  const layoutName = (id: string) => bundle?.layouts.find((l) => l.id === id)?.name;
  const saveBar = (next: ActivityItem[]) => void saveDeviceDoc("activity-bar", { items: next });
  const saveHeader = (next: typeof header) => void saveDeviceDoc("header", { items: next });
  const bar = useDrag();
  const head = useDrag();
  const keysDrag = useDrag();
  const keyOrder = useSetting<string[]>("terminal.extraKeysOrder") ?? [];
  const keyList = orderedKeys(keyOrder);
  const saveKeys = (list: { label: string; visible: boolean }[]) =>
    void updateSettings("device", { "terminal.extraKeysOrder": list.map((k) => (k.visible ? k.label : `-${k.label}`)) });
  const keyRows = keyList.map((k) => ({ label: k.key.label, title: k.key.title, visible: k.visible }));
  const rows = displayOrder(items);
  const groups = items.filter((i) => i.kind === "group");

  const update = (key: string, patch: Partial<ActivityItem>) => saveBar(items.map((x) => (itemKey(x) === key ? { ...x, ...patch } : x)));
  const dropBar = (from: string, to: string) => saveBar(dropOn(items, from, to === END ? null : to));

  const addGroup = async () => {
    const name = await promptDialog({ title: t("Neues Untermenü"), label: t("Name"), defaultValue: t("Werkzeuge"), maxLength: 40 });
    if (!name?.trim()) return;
    saveBar([...items, { kind: "group", ref: newGroupId(items), visible: true, label: name.trim(), icon: "folder" }]);
  };

  // Standardleiste (mit Untermenüs) wiederherstellen; ersetzt die eigene Leiste dieses Geräts
  const resetBar = async () => {
    const ok = await confirmDialog({
      title: t("Standardleiste wiederherstellen?"),
      text: t("Die Bereichsleiste dieses Geräts wird durch die mitgelieferte ersetzt (mit den Untermenüs Arbeiten, KI, Server und Layouts). Eigene Untermenüs und die Reihenfolge gehen verloren."),
      confirmLabel: t("Wiederherstellen"),
      danger: true,
    });
    if (ok) saveBar(ActivityBar.parse(defaults.activityBar).items);
  };
  const expert = useExpert();

  const dragged = bar.drag ? items.find((i) => itemKey(i) === bar.drag) : undefined;
  const hovered = bar.over ? items.find((i) => itemKey(i) === bar.over) : undefined;
  const intoGroup = hovered?.kind === "group" && dragged?.kind !== "group";

  return (
    <div className="stack">
      <h3>{t("Bereichsleiste")}</h3>
      <div className="row wrap">
        <p className="muted small grow">
          {t("Zeilen ziehen: auf einen Eintrag = davor einsortieren, auf ein Untermenü = hinein. Einträge mit „Expert“ erscheinen nur im Modus Expert.")}
        </p>
        <button className="ghost" onClick={() => void addGroup()}>
          <FolderPlus size={15} /> {t("Untermenü anlegen")}
        </button>
        <button className="ghost" onClick={() => void resetBar()}>
          <RotateCcw size={15} /> {t("Standardleiste wiederherstellen")}
        </button>
      </div>
      <ul className="order-list">
        {rows.map(({ item, depth }) => {
          const key = itemKey(item);
          const isGroup = item.kind === "group";
          const { label, icon: Icon } = isGroup ? { label: item.label || t("Untermenü"), icon: iconFor(item.icon ?? "folder") } : itemInfo(item, layoutName);
          // in Basic: Eintrag erscheint erst im Modus Expert
          const expertOnly = !expert && !isGroup && activityItemExpert(item) && !(item.kind === "panel" && item.ref === "settings");
          const siblings = items.filter((i) => (i.group ?? null) === (item.group ?? null));
          const pos = siblings.indexOf(item);
          const cls = [
            item.visible ? "" : "hidden-item",
            depth ? "child" : "",
            isGroup ? "group-row" : "",
            bar.drag === key ? "dragging" : "",
            bar.over === key && bar.drag !== key ? (intoGroup ? "drop-into" : "drop-before") : "",
          ].join(" ");
          return (
            <li key={key} className={cls} {...bar.row(key, dropBar)}>
              <GripVertical size={14} className="grip" />
              <label className="switch grow">
                <input type="checkbox" checked={item.visible} onChange={(e) => update(key, { visible: e.target.checked })} />
                <Icon size={16} />
                {isGroup ? (
                  <input
                    className="inline-name"
                    defaultValue={item.label ?? ""}
                    maxLength={40}
                    title={t("Name des Untermenüs")}
                    onClick={(e) => e.preventDefault()}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== item.label) update(key, { label: v });
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                ) : (
                  <span>
                    {label}
                    {expertOnly && <span className="badge" title={t("Erscheint nur im Modus Expert")}>{t("Expert")}</span>}
                  </span>
                )}
              </label>
              {isGroup ? (
                <>
                  <select value={item.icon ?? "folder"} title={t("Symbol")} onChange={(e) => update(key, { icon: e.target.value })}>
                    {GROUP_ICONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <button className="icon-btn" title={t("Untermenü auflösen (Einträge bleiben)")} onClick={() => saveBar(removeGroup(items, item.ref))}>
                    <Trash2 size={14} />
                  </button>
                </>
              ) : (
                groups.length > 0 && (
                  <select value={item.group ?? ""} title={t("Untermenü")} onChange={(e) => saveBar(setGroup(items, key, e.target.value || undefined))}>
                    <option value="">{t("– oberste Ebene –")}</option>
                    {groups.map((g) => (
                      <option key={g.ref} value={g.ref}>
                        {t("in: {name}", { name: g.label || t("Untermenü") })}
                      </option>
                    ))}
                  </select>
                )
              )}
              <button className="icon-btn" title={t("Nach oben")} disabled={pos <= 0} onClick={() => saveBar(moveSibling(items, key, -1))}>
                <ArrowUp size={14} />
              </button>
              <button className="icon-btn" title={t("Nach unten")} disabled={pos === siblings.length - 1} onClick={() => saveBar(moveSibling(items, key, 1))}>
                <ArrowDown size={14} />
              </button>
            </li>
          );
        })}
        {bar.drag && (
          <li className={`drop-end ${bar.over === END ? "drop-before" : ""}`} {...bar.target(END, dropBar)}>
            <span className="muted small">{t("hier ablegen: ans Ende, oberste Ebene")}</span>
          </li>
        )}
      </ul>

      <h3>{t("Zusatz-Tastenleiste (Terminal)")}</h3>
      <p className="muted small">{t("Tasten unter dem Terminal, vor allem fürs Handy. Ziehen zum Sortieren, Haken zum Ein- und Ausblenden.")}</p>
      <ul className="order-list">
        {keyRows.map((k, i) => (
          <li
            key={k.label}
            className={`${k.visible ? "" : "hidden-item"} ${keysDrag.drag === k.label ? "dragging" : ""} ${keysDrag.over === k.label && keysDrag.drag !== k.label ? "drop-before" : ""}`}
            {...keysDrag.row(k.label, (from, to) =>
              saveKeys(moveItem(keyRows, keyRows.findIndex((x) => x.label === from), keyRows.findIndex((x) => x.label === to))),
            )}
          >
            <GripVertical size={14} className="grip" />
            <label className="switch grow">
              <input type="checkbox" checked={k.visible} onChange={(e) => saveKeys(keyRows.map((x, j) => (j === i ? { ...x, visible: e.target.checked } : x)))} />
              <span className="mono">{k.label}</span> <span className="muted small">{k.title}</span>
            </label>
            <button className="icon-btn" title={t("Nach oben")} disabled={i === 0} onClick={() => saveKeys(moveItem(keyRows, i, i - 1))}>
              <ArrowUp size={14} />
            </button>
            <button className="icon-btn" title={t("Nach unten")} disabled={i === keyRows.length - 1} onClick={() => saveKeys(moveItem(keyRows, i, i + 1))}>
              <ArrowDown size={14} />
            </button>
          </li>
        ))}
      </ul>

      <h3>{t("Kopfzeile")}</h3>
      <p className="muted small">{t("Statusanzeigen oben. Zeilen ziehen oder mit den Pfeilen sortieren.")}</p>
      <ul className="order-list">
        {header.map((item, i) => (
          <li
            key={item.id}
            className={`${item.visible ? "" : "hidden-item"} ${head.drag === item.id ? "dragging" : ""} ${head.over === item.id && head.drag !== item.id ? "drop-before" : ""}`}
            {...head.row(item.id, (from, to) => saveHeader(moveItem(header, header.findIndex((h) => h.id === from), header.findIndex((h) => h.id === to))))}
          >
            <GripVertical size={14} className="grip" />
            <label className="switch grow">
              <input
                type="checkbox"
                checked={item.visible}
                onChange={(e) => saveHeader(header.map((x, j) => (j === i ? { ...x, visible: e.target.checked } : x)))}
              />
              <span>{STATUS_LABELS[item.id]}</span>
            </label>
            <button className="icon-btn" title={t("Nach oben")} disabled={i === 0} onClick={() => saveHeader(moveItem(header, i, i - 1))}>
              <ArrowUp size={14} />
            </button>
            <button className="icon-btn" title={t("Nach unten")} disabled={i === header.length - 1} onClick={() => saveHeader(moveItem(header, i, i + 1))}>
              <ArrowDown size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
