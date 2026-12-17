import React from "react";

export type NavTab = "tenders" | "sources" | "alerts" | "saved";

interface TopBarProps {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onSaveForAlerts: () => void;
  savedCount: number;
  alertCount: number;
  justSaved: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onNavigate,
  onSaveForAlerts,
  savedCount,
  alertCount,
  justSaved,
}) => {
  const navItems: { id: NavTab; label: string }[] = [
    { id: "tenders", label: "Tenders" },
    { id: "sources", label: "Sources" },
    { id: "alerts", label: alertCount > 0 ? `Alerts (${alertCount})` : "Alerts" },
    { id: "saved", label: savedCount > 0 ? `Saved (${savedCount})` : "Saved" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate("tenders")}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          TenderScout AI
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                  isActive
                    ? "text-slate-950 font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-teal-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onSaveForAlerts}
            className="min-h-[40px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {justSaved ? "Alert Filters Saved" : "Save for Alerts"}
          </button>
        </div>
      </div>
    </header>
  );
};
