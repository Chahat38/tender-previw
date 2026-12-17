import { FilterState, SavedPreferences, TenderAlert, TenderOpportunity, TenderStatus } from "./types.js";

/**
 * Display hygiene for buyer names:
 * - Drops a trailing parenthetical that repeats the name ("HEC (HEC)" -> "HEC")
 * - Collapses extra whitespace
 * - Preserves distinct acronyms like "(PIMS)" or "(PITB)"
 */
export function cleanBuyerName(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  const match = collapsed.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (!match) return collapsed;
  const base = match[1].trim();
  const inner = match[2].trim();
  if (base.toLowerCase() === inner.toLowerCase()) {
    return base;
  }
  return `${base} (${inner})`;
}

export function getTenderStatus(
  deadline: string | null,
  referenceDate: Date = new Date("2026-12-17T08:30:00+05:00")
): TenderStatus {
  if (!deadline) return "open";
  const deadlineMs = new Date(`${deadline}T23:59:59+05:00`).getTime();
  if (Number.isNaN(deadlineMs)) return "open";
  const diffDays = (deadlineMs - referenceDate.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return "closed";
  if (diffDays <= 7) return "closing";
  return "open";
}

export function daysUntilDeadline(
  deadline: string | null,
  referenceDate: Date = new Date("2026-12-17T08:30:00+05:00")
): number | null {
  if (!deadline) return null;
  const deadlineMs = new Date(`${deadline}T23:59:59+05:00`).getTime();
  if (Number.isNaN(deadlineMs)) return null;
  return Math.ceil((deadlineMs - referenceDate.getTime()) / (1000 * 60 * 60 * 24));
}

function escapeRegExp(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeWord(text: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed) return false;
  const pattern = new RegExp(`\\b${escapeRegExp(trimmed)}\\b`, "i");
  return pattern.test(text);
}

/**
 * Shared filter engine matching collector/filters.py semantics:
 * - Keyword search covers title, description, category, location, referenceNumber (NEVER buyer/organization).
 * - Exact reference number match ranks first; title hits outrank description hits.
 * - Exclude words check whole words in title, description, category (NEVER buyer/organization).
 * - Source filtering resolves through duplicateSources so secondary sources remain discoverable.
 */
export function filterOpportunities(
  items: TenderOpportunity[],
  filters: FilterState,
  referenceDate: Date = new Date("2026-12-17T08:30:00+05:00")
): TenderOpportunity[] {
  const q = filters.q.trim().toLowerCase();
  const buyer = filters.buyer.trim().toLowerCase();
  const excludes = filters.exclude.map((w) => w.trim()).filter(Boolean).slice(0, 10);

  const scored: { item: TenderOpportunity; rank: number }[] = [];

  for (const item of items) {
    const status = getTenderStatus(item.deadline, referenceDate);

    if (filters.status === "open" && status === "closed") continue;
    if (filters.status === "closing" && status !== "closing") continue;
    if (filters.status === "closed" && status !== "closed") continue;

    if (
      filters.hasDocsOnly &&
      !item.documents.some((doc) => doc.accessState === "available")
    ) {
      continue;
    }

    if (filters.industry && item.sector !== filters.industry) continue;
    if (filters.province && item.province !== filters.province) continue;
    if (filters.city && item.location !== filters.city) continue;
    if (filters.category && item.category !== filters.category) continue;
    if (filters.department && item.department !== filters.department) continue;
    if (filters.procurementType && item.procurementType !== filters.procurementType) continue;
    if (
      filters.sourceId &&
      item.sourceId !== filters.sourceId &&
      !item.duplicateSources.includes(filters.sourceId)
    ) {
      continue;
    }

    if (buyer) {
      const cleaned = cleanBuyerName(item.organization).toLowerCase();
      if (!cleaned.includes(buyer) && !item.organization.toLowerCase().includes(buyer)) {
        continue;
      }
    }

    if (excludes.length > 0) {
      const excludeHaystack = `${item.title}\n${item.description}\n${item.category}\n${item.sector}`;
      if (excludes.some((term) => containsWholeWord(excludeHaystack, term))) {
        continue;
      }
    }

    let rank = 0;
    if (q) {
      const refLower = (item.referenceNumber ?? "").toLowerCase();
      const extLower = item.externalId.toLowerCase();
      const titleLower = item.title.toLowerCase();
      const descLower = item.description.toLowerCase();
      const catLower = item.category.toLowerCase();
      const secLower = item.sector.toLowerCase();
      const locLower = item.location.toLowerCase();
      const provLower = item.province.toLowerCase();
      const procLower = item.procurementType.toLowerCase();
      const searchHaystack = `${titleLower} ${catLower} ${secLower} ${locLower} ${provLower} ${descLower} ${refLower} ${extLower} ${procLower}`;
      const qTerms = q.split(/\s+/).filter(Boolean);

      if ((refLower && refLower === q) || extLower === q) {
        rank = 100;
      } else if ((refLower && refLower.includes(q)) || extLower.includes(q)) {
        rank = 85;
      } else if (titleLower.includes(q)) {
        rank = 65;
      } else if (qTerms.length > 1 && qTerms.every((t) => titleLower.includes(t))) {
        rank = 50;
      } else if (catLower.includes(q) || locLower.includes(q) || secLower.includes(q)) {
        rank = 35;
      } else if (descLower.includes(q)) {
        rank = 25;
      } else if (qTerms.length > 1 && qTerms.every((t) => searchHaystack.includes(t))) {
        rank = qTerms.some((t) => titleLower.includes(t)) ? 30 : 20;
      } else {
        continue;
      }
    }

    scored.push({ item, rank });
  }

  scored.sort((a, b) => {
    if (q && b.rank !== a.rank) {
      return b.rank - a.rank;
    }
    if (filters.sort === "newest") {
      return b.item.publishedAt.localeCompare(a.item.publishedAt);
    }
    const aStatus = getTenderStatus(a.item.deadline, referenceDate);
    const bStatus = getTenderStatus(b.item.deadline, referenceDate);
    const aClosed = aStatus === "closed";
    const bClosed = bStatus === "closed";
    if (aClosed !== bClosed) return aClosed ? 1 : -1;

    if (!a.item.deadline && !b.item.deadline) {
      return b.item.publishedAt.localeCompare(a.item.publishedAt);
    }
    if (!a.item.deadline) return 1;
    if (!b.item.deadline) return -1;
    return a.item.deadline.localeCompare(b.item.deadline);
  });

  return scored.map((entry) => entry.item);
}

export function filterAlertsByPreferences(
  alerts: TenderAlert[],
  prefs: SavedPreferences
): TenderAlert[] {
  return alerts.filter((alert) => {
    if (prefs.sectors.length > 0 && !prefs.sectors.includes(alert.sector)) {
      return false;
    }
    if (prefs.sourceIds.length > 0 && !prefs.sourceIds.includes(alert.sourceId)) {
      return false;
    }
    if (
      prefs.buyers.length > 0 &&
      !prefs.buyers.some((b) => alert.buyer.toLowerCase().includes(b.toLowerCase()))
    ) {
      return false;
    }
    if (
      prefs.excludeWords.length > 0 &&
      prefs.excludeWords.some((term) => containsWholeWord(alert.opportunityTitle, term))
    ) {
      return false;
    }
    return true;
  });
}
