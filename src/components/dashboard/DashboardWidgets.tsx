"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import DashboardDialog from "./DashboardDialog";

export type DashboardWidget = {
  id: string;
  title: string;
  content: ReactNode;
  visible?: boolean;
  wide?: boolean;
  /** Al lado de otro widget de una columna ocupa un tercio en lugar de la mitad. */
  narrow?: boolean;
};

type WidgetSetting = { id: string; visible: boolean; wide: boolean };

export function readDashboardPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function writeDashboardPreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Keep changes for this visit. */ }
}

function readLayout(key: string): WidgetSetting[] {
  try {
    const value: unknown = JSON.parse(readDashboardPreference(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is WidgetSetting =>
      item && typeof item.id === "string" && typeof item.visible === "boolean" && typeof item.wide === "boolean");
  } catch {
    return [];
  }
}

function mergeLayout(widgets: DashboardWidget[], saved: WidgetSetting[]) {
  const available = new Map(widgets.map((widget) => [widget.id, widget]));
  const layout: WidgetSetting[] = [];
  for (const item of saved) {
    if (available.delete(item.id)) layout.push(item);
  }
  for (const widget of available.values()) {
    layout.push({ id: widget.id, visible: widget.visible ?? true, wide: widget.wide ?? false });
  }
  return layout;
}

export default function DashboardWidgets({ widgets, preferenceKey, editing, onClose }: {
  widgets: DashboardWidget[];
  preferenceKey: string;
  editing: boolean;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState(() => readLayout(preferenceKey));
  const layout = mergeLayout(widgets, saved);
  const catalog = new Map(widgets.map((widget) => [widget.id, widget]));
  const visible = layout.filter((item) => item.visible);

  // Dos widgets de una columna seguidos comparten fila.
  const spans: string[] = [];
  for (let i = 0; i < visible.length; i++) {
    const next = visible[i + 1];
    if (visible[i].wide) spans.push("xl:col-span-6");
    else if (!next || next.wide) spans.push("xl:col-span-3");
    else {
      const [a, b] = [visible[i], next].map(({ id }) => Boolean(catalog.get(id)?.narrow));
      spans.push(...(a === b ? ["xl:col-span-3", "xl:col-span-3"] : a ? ["xl:col-span-2", "xl:col-span-4"] : ["xl:col-span-4", "xl:col-span-2"]));
      i++;
    }
  }

  function save(draft: WidgetSetting[]) {
    const next = [...draft, ...saved.filter(({ id }) => !catalog.has(id))];
    setSaved(next);
    writeDashboardPreference(preferenceKey, JSON.stringify(next));
    onClose();
  }

  return (
    <>
      {visible.length ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-6" aria-label="Widgets del dashboard">
          {visible.map(({ id }, index) => (
            <div key={id} data-widget={id} className={`min-w-0 ${spans[index]}`}>
              {catalog.get(id)?.content}
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-brand-gray-300 bg-card p-5 text-sm text-brand-gray-700">
          Elige qué mostrar desde «Personalizar widgets».
        </p>
      )}
      {editing && <WidgetEditor layout={layout} catalog={catalog} onClose={onClose} onSave={save} />}
    </>
  );
}

function WidgetEditor({ layout, catalog, onClose, onSave }: {
  layout: WidgetSetting[];
  catalog: Map<string, DashboardWidget>;
  onClose: () => void;
  onSave: (layout: WidgetSetting[]) => void;
}) {
  const [draft, setDraft] = useState(layout);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function move(id: string, to: number) {
    const from = draft.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= draft.length || from === to) return;
    const next = [...draft];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setDraft(next);
    setAnnouncement(`${catalog.get(id)?.title}, posición ${to + 1} de ${draft.length}.`);
  }

  function change(id: string, fields: Partial<Omit<WidgetSetting, "id">>) {
    setDraft((items) => items.map((item) => item.id === id ? { ...item, ...fields } : item));
  }

  return (
    <DashboardDialog title="Personalizar widgets" onClose={onClose}>
      <p className="text-sm leading-5 text-brand-gray-700">Elige qué mostrar y usa las flechas para cambiar el orden. El ancho se aplica en escritorio.</p>
      <p role="status" className="sr-only">{announcement}</p>
      <ol className="mt-4 space-y-2">
        {draft.map(({ id, visible, wide }, index) => {
          const title = catalog.get(id)?.title;
          if (!title) return null;
          return (
            <li key={id}
              onDragOver={(event) => { if (dragging) event.preventDefault(); }}
              onDrop={(event) => { event.preventDefault(); if (dragging) move(dragging, index); setDragging(null); }}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-brand-gray-200 px-2 py-1.5">
              <span draggable onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", id);
                event.dataTransfer.effectAllowed = "move";
                setDragging(id);
              }} onDragEnd={() => setDragging(null)} className="hidden cursor-grab select-none text-brand-gray-600 sm:inline-flex" aria-hidden>
                <GripVertical className="size-4" />
              </span>
              <label className="flex min-h-10 min-w-0 flex-1 basis-36 cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={visible} onChange={(event) => change(id, { visible: event.target.checked })}
                  className="size-4 shrink-0 accent-brand-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red" />
                {title}
              </label>
              <div className="ml-auto flex items-center gap-1">
                <select aria-label={`Ancho de ${title}`} value={wide ? "wide" : "half"}
                  onChange={(event) => change(id, { wide: event.target.value === "wide" })}
                  className="h-9 rounded-md border border-brand-gray-200 bg-card px-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
                  <option value="half">Una columna</option>
                  <option value="wide">Ancho completo</option>
                </select>
                <Button type="button" size="icon" variant="ghost" className="size-9 aria-disabled:opacity-35" aria-disabled={index === 0}
                  aria-label={`Subir ${title}`} onClick={() => move(id, index - 1)}><ArrowUp aria-hidden /></Button>
                <Button type="button" size="icon" variant="ghost" className="size-9 aria-disabled:opacity-35" aria-disabled={index === draft.length - 1}
                  aria-label={`Bajar ${title}`} onClick={() => move(id, index + 1)}><ArrowDown aria-hidden /></Button>
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="sticky -bottom-4 mt-4 flex flex-wrap justify-between gap-2 border-t border-brand-gray-200 bg-card py-3 sm:-bottom-6">
        <Button type="button" variant="ghost" className="min-h-10" onClick={() => {
          setDraft(mergeLayout([...catalog.values()], []));
          setAnnouncement("Se restauró la distribución recomendada.");
        }}>Restaurar</Button>
        <Button type="button" className="min-h-10" onClick={() => onSave(draft)}>Guardar widgets</Button>
      </footer>
    </DashboardDialog>
  );
}
