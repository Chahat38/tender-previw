import React from "react";
import { ArrowUpRight, Bookmark, Trash2 } from "lucide-react";
import { cleanBuyerName, getTenderStatus } from "../shared/filters.js";
import { SavedPreferences, TenderAlert, TenderOpportunity } from "../shared/types.js";

interface AlertsAndSavedViewProps {
  mode: "alerts" | "saved";
  alerts: TenderAlert[];
  totalUnfilteredAlerts: number;
  preferences: SavedPreferences;
  savedOpportunities: TenderOpportunity[];
  onClearPreferences: () => void;
  onSelectTender: (opp: TenderOpportunity) => void;
  onOpenById: (id: number) => void;
  onToggleSave: (id: number) => void;
}

export const AlertsAndSavedView: React.FC<AlertsAndSavedViewProps> = ({
  mode,
  alerts,
  totalUnfilteredAlerts,
  preferences,
  savedOpportunities,
  onClearPreferences,
  onSelectTender,
  onOpenById,
  onToggleSave,
}) => {
  const hasPrefs =
    preferences.sectors.length > 0 ||
    preferences.sourceIds.length > 0 ||
    preferences.buyers.length > 0 ||
    preferences.excludeWords.length > 0;

  if (mode === "saved") {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
            Saved Watchlist
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Shortlisted procurement notices kept locally for rapid bid review and deadline tracking.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {savedOpportunities.length === 0 ? (
            <div className="px-6 py-14 text-center text-sm text-slate-600">
              No saved tenders yet. Bookmark any notice from the Tenders list to track it here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {savedOpportunities.map((opp) => {
                const status = getTenderStatus(opp.deadline);
                return (
                  <div
                    key={opp.id}
                    className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{opp.sourceName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cleanBuyerName(opp.organization)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{opp.deadline ?? "No deadline"}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700">{status}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectTender(opp)}
                        className="mt-1 text-left font-display text-base font-semibold text-slate-950 hover:text-teal-800"
                      >
                        {opp.title}
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleSave(opp.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Bookmark className="h-3.5 w-3.5" fill="currentColor" />
                        <span>Remove</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectTender(opp)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950">
            Procurement Alerts
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Deduplicated notifications per opportunity type, filtered automatically by your saved preferences and excluded terms.
          </p>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          Showing <span className="font-semibold text-slate-900">{alerts.length}</span> of{" "}
          <span>{totalUnfilteredAlerts}</span> alerts
        </div>
      </div>

      {/* Active Saved Filter Criteria */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold text-slate-900">Active Alert Filter Profile</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {hasPrefs
                ? [
                    preferences.sectors.length > 0 && `Industries: ${preferences.sectors.join(", ")}`,
                    preferences.sourceIds.length > 0 && `Sources: ${preferences.sourceIds.join(", ")}`,
                    preferences.buyers.length > 0 && `Buyer: ${preferences.buyers.join(", ")}`,
                    preferences.excludeWords.length > 0 &&
                      `Excluded: ${preferences.excludeWords.join(", ")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "No filter profile saved yet. Set filters on the Tenders view and click Save for Alerts."}
            </p>
          </div>
          {hasPrefs && (
            <button
              type="button"
              onClick={onClearPreferences}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Saved Filters</span>
            </button>
          )}
        </div>
      </section>

      {/* Alerts List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {alerts.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-600">
            No alerts match your saved filter profile.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-col justify-between gap-4 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        alert.type === "corrigendum"
                          ? "text-teal-800"
                          : alert.type === "deadline_approaching"
                            ? "text-amber-700"
                            : "text-slate-800"
                      }`}
                    >
                      {alert.type === "corrigendum"
                        ? "Corrigendum"
                        : alert.type === "deadline_approaching"
                          ? "Deadline Approaching"
                          : alert.type === "opportunity_updated"
                            ? "Updated"
                            : "New Match"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.sourceName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.sector}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Match {alert.score}/100
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenById(alert.opportunityId)}
                    className="mt-1 text-left font-display text-base font-semibold text-slate-950 hover:text-teal-800"
                  >
                    {alert.opportunityTitle}
                  </button>

                  <p className="mt-1 text-xs text-slate-600">
                    {alert.buyer} — {alert.message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenById(alert.opportunityId)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <span>Open Tender</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
