import React from "react";
import { Bookmark, ExternalLink, FileText, ArrowUpRight, RefreshCw } from "lucide-react";
import { cleanBuyerName, daysUntilDeadline, getTenderStatus } from "../shared/filters.js";
import { FilterState, SourceHealth, TenderOpportunity } from "../shared/types.js";
import { FilterBar } from "./FilterBar.js";

interface TendersWorkspaceProps {
  opportunities: TenderOpportunity[];
  allOpportunitiesCount: number;
  sources: SourceHealth[];
  filters: FilterState;
  savedIds: number[];
  loading: boolean;
  syncingLive?: boolean;
  onSyncLive?: () => void;
  onChangeFilters: (next: FilterState) => void;
  onResetFilters: () => void;
  onSelectTender: (tender: TenderOpportunity) => void;
  onToggleSave: (id: number) => void;
}

export const TendersWorkspace: React.FC<TendersWorkspaceProps> = ({
  opportunities,
  allOpportunitiesCount,
  sources,
  filters,
  savedIds,
  loading,
  syncingLive = false,
  onSyncLive,
  onChangeFilters,
  onResetFilters,
  onSelectTender,
  onToggleSave,
}) => {
  const closingSoonCount = opportunities.filter((o) => getTenderStatus(o.deadline) === "closing").length;
  const withDocsCount = opportunities.filter((o) => o.documents.length > 0).length;
  const activeSourceCount = sources.filter((s) => s.status === "active").length;

  return (
    <div className="space-y-6">
      {/* Compact Header & Real Counts Strip */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 text-balance">
            Public Procurement Opportunities
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compliance-gated tender intelligence across federal, provincial, and public-enterprise portals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-slate-500 tabular-nums">
            Showing <span className="font-semibold text-slate-900">{opportunities.length}</span> of{" "}
            <span>{allOpportunitiesCount}</span> live notices
          </div>
          {onSyncLive && (
            <button
              type="button"
              onClick={onSyncLive}
              disabled={syncingLive}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-teal-700 ${syncingLive ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{syncingLive ? "Syncing portals..." : "Refresh Live Portals"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Summary KPI Strip (real counts only, tabular numerals) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Matching Notices</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {opportunities.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Closing Within 7 Days</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {closingSoonCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">With Tender Documents</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-950 tabular-nums">
            {withDocsCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Active Sources</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-teal-700 tabular-nums">
            {activeSourceCount}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        sources={sources}
        onChange={onChangeFilters}
        onReset={onResetFilters}
      />

      {/* Opportunities List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="animate-pulse px-5 py-4">
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="mt-2.5 h-3 w-1/2 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : opportunities.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">
              No tenders match the current filter combination.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting your search keywords, industry, province, or document visibility filters.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {opportunities.map((opp) => {
              const status = getTenderStatus(opp.deadline);
              const daysLeft = daysUntilDeadline(opp.deadline);
              const buyer = cleanBuyerName(opp.organization);
              const isSaved = savedIds.includes(opp.id);
              const extractedCount = opp.documents.filter(
                (d) => d.extractionStatus === "extracted"
              ).length;

              return (
                <article
                  key={opp.id}
                  className="group flex flex-col justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50/80 md:flex-row md:items-center"
                >
                  <div className="min-w-0 flex-1">
                    {/* Clean unboxed metadata line (Zero-Pill discipline) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <a
                        href={opp.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open exact notice on ${opp.sourceName}: ${opp.sourceUrl}`}
                        className="inline-flex items-center gap-1 font-medium text-teal-800 hover:underline"
                      >
                        <span>{opp.sourceName}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <span aria-hidden="true">·</span>
                      <span>{opp.location}</span>
                      <span aria-hidden="true">·</span>
                      <span>{opp.sector}</span>
                      {opp.referenceNumber && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700 tabular-nums">
                            {opp.referenceNumber}
                          </span>
                        </>
                      )}
                      {opp.sourceCount > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Seen on {opp.sourceCount} portals</span>
                        </>
                      )}
                    </div>

                    {/* Primary Title */}
                    <h2 className="mt-1.5 font-display text-base font-semibold leading-snug text-slate-950">
                      <button
                        type="button"
                        onClick={() => onSelectTender(opp)}
                        className="text-left transition-colors hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                      >
                        {opp.title}
                      </button>
                    </h2>

                    {/* Buyer & Document Provenance Summary */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{buyer}</span>
                      <span aria-hidden="true" className="text-slate-300">|</span>
                      <span>{opp.procurementType}</span>
                      {opp.documents.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">|</span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <FileText className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            <span className="tabular-nums">
                              {extractedCount > 0
                                ? `${extractedCount} extracted PDF${extractedCount > 1 ? "s" : ""}`
                                : `${opp.documents.length} portal document`}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Right Action & Deadline Column */}
                  <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-3 md:justify-end md:border-t-0 md:pt-0 shrink-0">
                    <div className="text-left md:text-right">
                      <div
                        className={`text-xs font-semibold tabular-nums ${
                          status === "closed"
                            ? "text-rose-700"
                            : status === "closing"
                              ? "text-amber-700"
                              : "text-emerald-700"
                        }`}
                      >
                        {status === "closed"
                          ? "Closed"
                          : status === "closing" && daysLeft !== null
                            ? `Closing in ${daysLeft}d`
                            : "Open"}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                        {opp.deadline ?? "No deadline listed"}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleSave(opp.id)}
                        aria-label={isSaved ? "Remove from saved tenders" : "Save tender"}
                        className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors ${
                          isSaved
                            ? "border-teal-700 bg-teal-50 text-teal-800"
                            : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        <Bookmark className="h-4 w-4" fill={isSaved ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectTender(opp)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <span>Inspect</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
