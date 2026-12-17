import React, { useMemo, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { ALL_SECTORS, CANONICAL_CITIES, INITIAL_OPPORTUNITIES } from "../shared/data.js";
import { FilterState, SourceHealth } from "../shared/types.js";

interface FilterBarProps {
  filters: FilterState;
  sources: SourceHealth[];
  onChange: (next: FilterState) => void;
  onReset: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  sources,
  onChange,
  onReset,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeFilterCount =
    (filters.q ? 1 : 0) +
    (filters.status !== "open" ? 1 : 0) +
    (filters.sourceId ? 1 : 0) +
    (filters.city ? 1 : 0) +
    (filters.industry ? 1 : 0) +
    (filters.category ? 1 : 0) +
    (filters.department ? 1 : 0) +
    (filters.procurementType ? 1 : 0) +
    (!filters.hasDocsOnly ? 1 : 0);

  const visibleSources = useMemo(
    () => sources.filter((s) => s.tenderCount > 0),
    [sources]
  );

  const catalogPool = useMemo(
    () =>
      filters.hasDocsOnly
        ? INITIAL_OPPORTUNITIES.filter((o) =>
            o.documents.some((d) => d.accessState === "available")
          )
        : INITIAL_OPPORTUNITIES,
    [filters.hasDocsOnly]
  );

  const availableCities = useMemo(() => {
    const present = new Set(catalogPool.map((o) => o.location));
    return CANONICAL_CITIES.filter((city) => present.has(city));
  }, [catalogPool]);

  const availableIndustries = useMemo(() => {
    const present = new Set(catalogPool.map((o) => o.sector));
    return ALL_SECTORS.filter((sec) => present.has(sec));
  }, [catalogPool]);

  const availableCategories = useMemo(
    () => Array.from(new Set(catalogPool.map((o) => o.category).filter(Boolean))).sort(),
    [catalogPool]
  );

  const availableDepartments = useMemo(
    () => Array.from(new Set(catalogPool.map((o) => o.department).filter(Boolean))).sort(),
    [catalogPool]
  );

  const availableTypes = useMemo(
    () => Array.from(new Set(catalogPool.map((o) => o.procurementType).filter(Boolean))).sort(),
    [catalogPool]
  );

  const selectClass = (isActive: boolean) =>
    `h-10 w-full rounded-lg border px-3 text-sm transition-colors focus:border-teal-700 focus:outline-none ${
      isActive
        ? "border-teal-600 bg-teal-50/40 font-medium text-slate-950"
        : "border-slate-200 bg-white text-slate-900"
    }`;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      {/* Search + Status Control + Mobile Filter Toggle */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={filters.q}
            onChange={(e) => onChange({ ...filters, q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape" && filters.q) {
                onChange({ ...filters, q: "" });
              }
            }}
            placeholder="Search keywords, city, or reference # (e.g. firewall, 193356)..."
            aria-label="Search tenders by keyword or reference number"
            className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none"
          />
          {filters.q && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, q: "" })}
              aria-label="Clear search query"
              className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Status Segmented Control */}
        <div
          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-1 shrink-0"
          role="group"
          aria-label="Tender deadline status"
        >
          {(
            [
              { id: "open", label: "Open" },
              { id: "closing", label: "Closing 7d" },
              { id: "closed", label: "Closed" },
              { id: "all", label: "All" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...filters, status: opt.id })}
              className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filters.status === opt.id
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Mobile Toggle Button (>= 44px touch target) */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ""}</span>
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Detailed Filters Grid: Sources, City, Industry, Category, Department, Type */}
      <div className={`${mobileOpen ? "mt-4 block" : "hidden lg:mt-4 lg:block"}`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="filter-source" className="mb-1 block text-xs font-medium text-slate-600">
              Sources
            </label>
            <select
              id="filter-source"
              value={filters.sourceId}
              onChange={(e) => onChange({ ...filters, sourceId: e.target.value })}
              className={selectClass(Boolean(filters.sourceId))}
            >
              <option value="">All sources ({visibleSources.length})</option>
              {visibleSources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name} ({src.tenderCount})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-city" className="mb-1 block text-xs font-medium text-slate-600">
              City
            </label>
            <select
              id="filter-city"
              value={filters.city}
              onChange={(e) => onChange({ ...filters, city: e.target.value })}
              className={selectClass(Boolean(filters.city))}
            >
              <option value="">All cities</option>
              {availableCities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-industry" className="mb-1 block text-xs font-medium text-slate-600">
              Industry
            </label>
            <select
              id="filter-industry"
              value={filters.industry}
              onChange={(e) => onChange({ ...filters, industry: e.target.value })}
              className={selectClass(Boolean(filters.industry))}
            >
              <option value="">All industries</option>
              {availableIndustries.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className="mb-1 block text-xs font-medium text-slate-600">
              Category
            </label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(e) => onChange({ ...filters, category: e.target.value })}
              className={selectClass(Boolean(filters.category))}
            >
              <option value="">All categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-department" className="mb-1 block text-xs font-medium text-slate-600">
              Department
            </label>
            <select
              id="filter-department"
              value={filters.department}
              onChange={(e) => onChange({ ...filters, department: e.target.value })}
              className={selectClass(Boolean(filters.department))}
            >
              <option value="">All departments</option>
              {availableDepartments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-type" className="mb-1 block text-xs font-medium text-slate-600">
              Type
            </label>
            <select
              id="filter-type"
              value={filters.procurementType}
              onChange={(e) => onChange({ ...filters, procurementType: e.target.value })}
              className={selectClass(Boolean(filters.procurementType))}
            >
              <option value="">All types</option>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Document Visibility & Reset Row */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 select-none">
            <input
              type="checkbox"
              checked={filters.hasDocsOnly}
              onChange={(e) => onChange({ ...filters, hasDocsOnly: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span>Hide tenders without docs</span>
          </label>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="hidden min-h-[34px] rounded-md px-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 lg:inline-block whitespace-nowrap shrink-0"
            >
              Reset filters ({activeFilterCount})
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
