import React, { useCallback, useEffect, useState } from "react";
import { AlertsAndSavedView } from "./components/AlertsAndSavedView.js";
import { SourcesView } from "./components/SourcesView.js";
import { TenderDetailView } from "./components/TenderDetailView.js";
import { TendersWorkspace } from "./components/TendersWorkspace.js";
import { NavTab, TopBar } from "./components/TopBar.js";
import { INITIAL_OPPORTUNITIES } from "./shared/data.js";
import {
  FilterState,
  SavedPreferences,
  SourceHealth,
  TenderAlert,
  TenderOpportunity,
} from "./shared/types.js";

const DEFAULT_FILTERS: FilterState = {
  q: "",
  buyer: "",
  status: "open",
  industry: "",
  province: "",
  city: "",
  sourceId: "",
  category: "",
  department: "",
  procurementType: "",
  exclude: [],
  hasDocsOnly: false,
  sort: "closing_soon",
};

const SAVED_STORAGE_KEY = "tenderscout_saved_ids_v2";

function parseFiltersFromHash(): { tab: NavTab; tenderId: number | null; filters: FilterState } {
  const raw = window.location.hash.replace(/^#/, "");
  const [pathPart, queryPart] = raw.split("?");
  const params = new URLSearchParams(queryPart ?? "");

  let tab: NavTab = "tenders";
  let tenderId: number | null = null;

  if (pathPart === "/sources") tab = "sources";
  else if (pathPart === "/alerts") tab = "alerts";
  else if (pathPart === "/saved") tab = "saved";
  else if (pathPart?.startsWith("/tenders/")) {
    const id = Number(pathPart.replace("/tenders/", ""));
    if (Number.isFinite(id) && id > 0) tenderId = id;
  }

  const statusParam = params.get("status");
  const status: FilterState["status"] =
    statusParam === "open" ||
    statusParam === "closing" ||
    statusParam === "closed" ||
    statusParam === "all"
      ? statusParam
      : "open";

  const excludeParam = params.get("exclude");

  return {
    tab,
    tenderId,
    filters: {
      q: params.get("q") ?? "",
      buyer: params.get("buyer") ?? "",
      status,
      industry: params.get("industry") ?? "",
      province: params.get("province") ?? "",
      city: params.get("city") ?? "",
      sourceId: params.get("source") ?? "",
      category: params.get("category") ?? "",
      department: params.get("department") ?? "",
      procurementType: params.get("type") ?? "",
      exclude: excludeParam
        ? excludeParam
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      hasDocsOnly: params.get("has_docs") === "true",
      sort: params.get("sort") === "newest" ? "newest" : "closing_soon",
    },
  };
}

function writeHash(tab: NavTab, tenderId: number | null, filters: FilterState): void {
  if (tenderId !== null) {
    window.location.hash = `/tenders/${tenderId}`;
    return;
  }
  if (tab !== "tenders") {
    window.location.hash = `/${tab}`;
    return;
  }
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.buyer) params.set("buyer", filters.buyer);
  if (filters.status !== "open") params.set("status", filters.status);
  if (filters.industry) params.set("industry", filters.industry);
  if (filters.province) params.set("province", filters.province);
  if (filters.city) params.set("city", filters.city);
  if (filters.sourceId) params.set("source", filters.sourceId);
  if (filters.category) params.set("category", filters.category);
  if (filters.department) params.set("department", filters.department);
  if (filters.procurementType) params.set("type", filters.procurementType);
  if (filters.exclude.length > 0) params.set("exclude", filters.exclude.join(","));
  if (filters.hasDocsOnly) params.set("has_docs", "true");
  if (filters.sort !== "closing_soon") params.set("sort", filters.sort);

  const qs = params.toString();
  window.location.hash = qs ? `/tenders?${qs}` : `/tenders`;
}

export default function App() {
  const initialRoute = parseFiltersFromHash();
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [selectedTenderId, setSelectedTenderId] = useState<number | null>(initialRoute.tenderId);
  const [filters, setFilters] = useState<FilterState>(initialRoute.filters);

  const [opportunities, setOpportunities] = useState<TenderOpportunity[]>([]);
  const [allCount, setAllCount] = useState<number>(INITIAL_OPPORTUNITIES.length);
  const [selectedTender, setSelectedTender] = useState<TenderOpportunity | null>(null);
  const [loadingOpps, setLoadingOpps] = useState<boolean>(true);

  const [sources, setSources] = useState<SourceHealth[]>([]);
  const [alerts, setAlerts] = useState<TenderAlert[]>([]);
  const [totalUnfilteredAlerts, setTotalUnfilteredAlerts] = useState<number>(0);
  const [preferences, setPreferences] = useState<SavedPreferences>({
    sectors: [],
    sourceIds: [],
    buyers: [],
    excludeWords: [],
  });
  const [justSavedPrefs, setJustSavedPrefs] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);

  const [savedIds, setSavedIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // ignore storage quota errors
    }
  }, [savedIds]);

  const fetchFilteredOpportunities = useCallback(async (currentFilters: FilterState) => {
    setLoadingOpps(true);
    try {
      const params = new URLSearchParams();
      if (currentFilters.q) params.set("q", currentFilters.q);
      if (currentFilters.buyer) params.set("buyer", currentFilters.buyer);
      params.set("status", currentFilters.status);
      if (currentFilters.industry) params.set("industry", currentFilters.industry);
      if (currentFilters.province) params.set("province", currentFilters.province);
      if (currentFilters.city) params.set("city", currentFilters.city);
      if (currentFilters.sourceId) params.set("source_id", currentFilters.sourceId);
      if (currentFilters.category) params.set("category", currentFilters.category);
      if (currentFilters.department) params.set("department", currentFilters.department);
      if (currentFilters.procurementType) params.set("type", currentFilters.procurementType);
      if (currentFilters.exclude.length > 0) {
        params.set("exclude", currentFilters.exclude.join(","));
      }
      params.set("has_docs", currentFilters.hasDocsOnly ? "true" : "false");
      params.set("sort", currentFilters.sort);

      const res = await fetch(`/api/opportunities?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOpportunities(data.items ?? []);
      }
    } finally {
      setLoadingOpps(false);
    }
  }, []);

  const fetchStaticAndAlerts = useCallback(async () => {
    const [healthRes, sourcesRes, alertsRes] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/sources"),
      fetch("/api/alerts"),
    ]);
    if (healthRes.ok) {
      const h = await healthRes.json();
      setAllCount(h.opportunities_count ?? INITIAL_OPPORTUNITIES.length);
    }
    if (sourcesRes.ok) {
      const s = await sourcesRes.json();
      setSources(s.items ?? []);
    }
    if (alertsRes.ok) {
      const a = await alertsRes.json();
      setAlerts(a.items ?? []);
      setTotalUnfilteredAlerts(a.total_unfiltered ?? 0);
      if (a.preferences) setPreferences(a.preferences);
    }
  }, []);

  useEffect(() => {
    void fetchStaticAndAlerts();
  }, [fetchStaticAndAlerts]);

  useEffect(() => {
    void fetchFilteredOpportunities(filters);
  }, [filters, fetchFilteredOpportunities]);

  useEffect(() => {
    if (selectedTenderId === null) {
      setSelectedTender(null);
      return;
    }
    let active = true;
    void fetch(`/api/opportunities/${selectedTenderId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setSelectedTender(data as TenderOpportunity);
      });
    return () => {
      active = false;
    };
  }, [selectedTenderId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseFiltersFromHash();
      setActiveTab(parsed.tab);
      setSelectedTenderId(parsed.tenderId);
      setFilters(parsed.filters);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleChangeFilters = (next: FilterState) => {
    setFilters(next);
    writeHash("tenders", null, next);
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    writeHash("tenders", null, DEFAULT_FILTERS);
  };

  const handleNavigate = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedTenderId(null);
    writeHash(tab, null, filters);
  };

  const handleSelectTender = (opp: TenderOpportunity) => {
    setSelectedTenderId(opp.id);
    setSelectedTender(opp);
    writeHash("tenders", opp.id, filters);
  };

  const handleOpenById = (id: number) => {
    setActiveTab("tenders");
    setSelectedTenderId(id);
    writeHash("tenders", id, filters);
  };

  const handleToggleSave = (id: number) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveForAlerts = async () => {
    const nextPrefs: SavedPreferences = {
      sectors: filters.industry ? [filters.industry] : [],
      sourceIds: filters.sourceId ? [filters.sourceId] : [],
      buyers: filters.buyer ? [filters.buyer] : [],
      excludeWords: filters.exclude,
    };
    const res = await fetch("/api/profiles/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextPrefs),
    });
    if (res.ok) {
      await fetchStaticAndAlerts();
      setJustSavedPrefs(true);
      window.setTimeout(() => setJustSavedPrefs(false), 2500);
    }
  };

  const handleClearPreferences = async () => {
    const empty: SavedPreferences = {
      sectors: [],
      sourceIds: [],
      buyers: [],
      excludeWords: [],
    };
    const res = await fetch("/api/profiles/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(empty),
    });
    if (res.ok) {
      await fetchStaticAndAlerts();
    }
  };

  const handleSyncLive = async () => {
    if (syncingLive) return;
    setSyncingLive(true);
    try {
      const res = await fetch("/api/sources/sync", { method: "POST" });
      if (res.ok) {
        await Promise.all([fetchStaticAndAlerts(), fetchFilteredOpportunities(filters)]);
      }
    } finally {
      setSyncingLive(false);
    }
  };

  const savedOpportunities = savedIds
    .map(
      (id) =>
        opportunities.find((live) => live.id === id) ??
        INITIAL_OPPORTUNITIES.find((snap) => snap.id === id)
    )
    .filter((o): o is TenderOpportunity => Boolean(o));

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onNavigate={handleNavigate}
        onSaveForAlerts={() => void handleSaveForAlerts()}
        savedCount={savedIds.length}
        alertCount={alerts.length}
        justSaved={justSavedPrefs}
      />

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {selectedTender ? (
          <TenderDetailView
            tender={selectedTender}
            isSaved={savedIds.includes(selectedTender.id)}
            onBack={() => {
              setSelectedTenderId(null);
              writeHash("tenders", null, filters);
            }}
            onToggleSave={handleToggleSave}
          />
        ) : activeTab === "sources" ? (
          <SourcesView
            sources={sources}
            syncingLive={syncingLive}
            onSyncLive={() => void handleSyncLive()}
            onFilterBySource={(sourceId) => {
              const next = { ...filters, sourceId };
              setFilters(next);
              setActiveTab("tenders");
              setSelectedTenderId(null);
              writeHash("tenders", null, next);
            }}
          />
        ) : activeTab === "alerts" ? (
          <AlertsAndSavedView
            mode="alerts"
            alerts={alerts}
            totalUnfilteredAlerts={totalUnfilteredAlerts}
            preferences={preferences}
            savedOpportunities={savedOpportunities}
            onClearPreferences={() => void handleClearPreferences()}
            onSelectTender={handleSelectTender}
            onOpenById={handleOpenById}
            onToggleSave={handleToggleSave}
          />
        ) : activeTab === "saved" ? (
          <AlertsAndSavedView
            mode="saved"
            alerts={alerts}
            totalUnfilteredAlerts={totalUnfilteredAlerts}
            preferences={preferences}
            savedOpportunities={savedOpportunities}
            onClearPreferences={() => void handleClearPreferences()}
            onSelectTender={handleSelectTender}
            onOpenById={handleOpenById}
            onToggleSave={handleToggleSave}
          />
        ) : (
          <TendersWorkspace
            opportunities={opportunities}
            allOpportunitiesCount={allCount}
            sources={sources}
            filters={filters}
            savedIds={savedIds}
            loading={loadingOpps}
            syncingLive={syncingLive}
            onSyncLive={() => void handleSyncLive()}
            onChangeFilters={handleChangeFilters}
            onResetFilters={handleResetFilters}
            onSelectTender={handleSelectTender}
            onToggleSave={handleToggleSave}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-col justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <span>TenderScout AI — Public Procurement Intelligence</span>
          <span>Public portals only · Compliance-gated collection · Ephemeral document sessions</span>
        </div>
      </footer>
    </div>
  );
}
