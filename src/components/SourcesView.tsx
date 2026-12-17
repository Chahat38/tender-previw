import React from "react";
import { ArrowUpRight, ExternalLink, RefreshCw } from "lucide-react";
import { SourceHealth } from "../shared/types.js";

interface SourcesViewProps {
  sources: SourceHealth[];
  syncingLive?: boolean;
  onSyncLive?: () => void;
  onFilterBySource?: (sourceId: string) => void;
}

export const SourcesView: React.FC<SourcesViewProps> = ({
  sources,
  syncingLive = false,
  onSyncLive,
  onFilterBySource,
}) => {
  const activeSources = sources.filter((s) => s.tenderCount > 0);
  const totalTenders = activeSources.reduce((acc, s) => acc + s.tenderCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 text-balance">
            Active Procurement Sources
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Showing only portals with indexed, downloadable tender notices. Every collector obeys robots.txt and never bypasses logins or captchas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-slate-500 tabular-nums">
            <span className="font-semibold text-slate-900">{activeSources.length}</span> active portals ·{" "}
            <span className="font-semibold text-slate-900">{totalTenders.toLocaleString()}</span>{" "}
            indexed notices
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
              <span>{syncingLive ? "Syncing..." : "Sync Live Portals"}</span>
            </button>
          )}
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-semibold text-slate-950">
            Sources With Available Tenders
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="px-5 py-3">Portal</th>
                <th className="px-4 py-3 text-right">Tenders</th>
                <th className="px-4 py-3 text-right">With Docs</th>
                <th className="px-4 py-3">Robots Policy</th>
                <th className="px-4 py-3">Last Crawled</th>
                <th className="px-5 py-3">Notes</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeSources.map((src) => (
                <tr key={src.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                    <a
                      href={src.baseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-teal-800"
                    >
                      <span>{src.name}</span>
                      <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    </a>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {src.tenderCount.toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {src.documentsWithLinks}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                    {src.robotsVerdict === "allowed"
                      ? "Robots allowed"
                      : src.robotsVerdict === "no_robots_declared"
                        ? "No rules (404)"
                        : "Chrome DOM fallback"}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(src.lastCrawledAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600 min-w-[240px]">
                    {src.publicNote}
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    {onFilterBySource && (
                      <button
                        type="button"
                        onClick={() => onFilterBySource(src.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <span>View tenders</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
