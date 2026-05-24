import {
  DOCUMENT_CATALOG,
  type DocumentDefinition,
} from "@/lib/documents/catalog";

interface Group {
  institution: string;
  items: DocumentDefinition[];
}

function groupByInstitution(): Group[] {
  const map = new Map<string, DocumentDefinition[]>();
  for (const d of DOCUMENT_CATALOG) {
    const key = d.institution;
    const list = map.get(key) ?? [];
    list.push(d);
    map.set(key, list);
  }
  return Array.from(map.entries()).map(([institution, items]) => ({
    institution,
    items,
  }));
}

export function CoverageMatrix() {
  const groups = groupByInstitution();
  const autoCount = DOCUMENT_CATALOG.filter((d) => d.mode === "auto").length;
  const manualCount = DOCUMENT_CATALOG.filter((d) => d.mode === "manual").length;

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500">
        총 {DOCUMENT_CATALOG.length}개 자료 — 자동 수집 {autoCount}개,
        직접 업로드 {manualCount}개
      </p>

      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.institution}>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              {g.institution}
            </p>
            <ul className="mt-1.5 divide-y divide-zinc-100 dark:divide-zinc-800">
              {g.items.map((d) => (
                <li
                  key={`${d.category}.${d.documentType}`}
                  className="flex items-start justify-between gap-3 py-2 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{d.label}</p>
                    <p className="text-xs text-zinc-500">{d.description}</p>
                  </div>
                  <ModeBadge mode={d.mode} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function ModeBadge({ mode }: { mode: "auto" | "manual" }) {
  if (mode === "auto") {
    return (
      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        자동 수집
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
      직접 업로드
    </span>
  );
}
