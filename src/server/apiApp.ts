import crypto from "crypto";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import {
  buildAlertsFromOpportunities,
  INITIAL_ALERTS,
  INITIAL_OPPORTUNITIES,
  REGISTERED_SOURCES,
  REQUESTED_SOURCE_COVERAGE,
} from "../shared/data.js";
import { collectLiveTenders, fetchLiveDetailChunks } from "./liveCollector.js";
import { filterAlertsByPreferences, filterOpportunities } from "../shared/filters.js";
import {
  AnalysisFieldResult,
  AnalysisRunState,
  ChatCitation,
  DocumentPageChunk,
  FilterState,
  IndustrySector,
  SavedPreferences,
  TenderAlert,
  TenderOpportunity,
} from "../shared/types.js";

const SESSION_TTL_MS = 60 * 60 * 1000; // 60 minutes

let opportunities: TenderOpportunity[] = structuredClone(INITIAL_OPPORTUNITIES);
let alerts: TenderAlert[] = structuredClone(INITIAL_ALERTS);
let lastSyncedAt: string | null = null;
let syncPromise: Promise<{ count: number; sourceStats: Record<string, { count: number; ok: boolean; error?: string }> }> | null = null;

async function syncLiveOpportunities(force = false): Promise<{
  count: number;
  sourceStats: Record<string, { count: number; ok: boolean; error?: string }>;
}> {
  if (syncPromise) return syncPromise;
  if (!force && lastSyncedAt && Date.now() - new Date(lastSyncedAt).getTime() < 15 * 60 * 1000) {
    return { count: opportunities.length, sourceStats: {} };
  }
  syncPromise = (async () => {
    try {
      const { items, sourceStats } = await collectLiveTenders();
      if (items.length > 0) {
        const userCorrections = new Map<number, { sector: IndustrySector; changes: TenderOpportunity["changes"] }>();
        for (const old of opportunities) {
          if (old.sectorSource === "user") {
            userCorrections.set(old.id, { sector: old.sector, changes: old.changes });
          }
        }
        opportunities = items.map((item) => {
          const corr = userCorrections.get(item.id);
          if (!corr) return item;
          return {
            ...item,
            sector: corr.sector,
            sectorSource: "user",
            changes: corr.changes,
          };
        });
        alerts = buildAlertsFromOpportunities(opportunities);
        lastSyncedAt = new Date().toISOString();
      }
      return { count: opportunities.length, sourceStats };
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

let savedPreferences: SavedPreferences = {
  sectors: [],
  sourceIds: [],
  buyers: [],
  excludeWords: [],
};

interface EphemeralSession {
  sessionId: string;
  opportunityId: number;
  createdAt: number;
  expiresAt: number;
  chunks: DocumentPageChunk[];
  notes: string[];
}

const activeSessions = new Map<number, EphemeralSession>();
const analysisRuns = new Map<number, AnalysisRunState>();
const cancelFlags = new Map<number, boolean>();
const explicitlyCleaned = new Set<number>();

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function defaultRunState(opportunityId: number): AnalysisRunState {
  return {
    opportunity_id: opportunityId,
    status: "idle",
    stage: "Not started",
    session_id: null,
    session_expires_at: null,
    started_at: null,
    completed_at: null,
    summary: null,
    fields: [],
    notes: [],
    documents: [],
    research: {
      pages_discovered: 0,
      documents_discovered: 0,
      documents_processed: 0,
      tables_extracted: 0,
      tool_calls: 0,
      errors: [],
      warnings: [],
    },
    provider_mode: process.env.GEMINI_API_KEY ? "gemini" : "deterministic",
  };
}

function cleanupExpiredSessions(): void {
  const now = Date.now();
  for (const [oppId, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(oppId);
      const run = analysisRuns.get(oppId);
      if (run) {
        run.session_id = null;
        run.session_expires_at = null;
      }
    }
  }
}

const STOP_WORDS = new Set([
  "what",
  "which",
  "where",
  "when",
  "who",
  "why",
  "how",
  "this",
  "that",
  "these",
  "those",
  "the",
  "is",
  "are",
  "was",
  "were",
  "for",
  "and",
  "with",
  "from",
  "about",
  "into",
  "can",
  "does",
  "do",
  "have",
  "has",
  "will",
  "would",
  "should",
  "could",
  "please",
  "tell",
  "explain",
  "give",
  "show",
  "tender",
  "tenders",
  "kya",
  "hai",
  "hain",
  "ho",
  "ka",
  "ki",
  "ke",
  "ko",
  "mein",
  "me",
  "mai",
  "se",
  "aur",
  "ya",
  "ye",
  "woh",
  "wo",
  "is",
  "iss",
  "batao",
  "batayein",
  "bata",
  "karna",
  "karni",
  "kar",
  "chahiye",
  "kitni",
  "kitna",
  "kitne",
  "konsa",
  "konsi",
  "kon",
  "mujhe",
  "hum",
  "aap",
]);

const QUERY_SYNONYMS: Record<string, string[]> = {
  fee: ["challan", "non-refundable", "document_fee"],
  challan: ["fee", "non-refundable", "treasury"],
  qeemat: ["fee", "cost", "estimated", "value"],
  paise: ["fee", "cost", "security", "budget"],
  security: ["earnest", "cdr", "guarantee", "bond", "refundable", "bid_security"],
  zamanat: ["security", "earnest", "cdr", "guarantee", "bond"],
  cdr: ["security", "earnest", "guarantee", "deposit"],
  earnest: ["security", "cdr", "guarantee"],
  guarantee: ["security", "performance", "bond"],
  bond: ["security", "performance", "guarantee"],
  eligible: ["eligibility", "criteria", "applicants", "ntn", "atl", "fbr", "pec", "turnover", "license"],
  eligibility: ["criteria", "applicants", "ntn", "atl", "fbr", "pec", "turnover", "license", "experience"],
  qualify: ["eligibility", "criteria", "applicants", "turnover", "experience"],
  shart: ["eligibility", "criteria", "mandatory", "requirements"],
  sharaait: ["eligibility", "criteria", "mandatory", "requirements"],
  jv: ["joint", "venture", "partners", "consortium"],
  joint: ["venture", "partners", "consortium"],
  partner: ["joint", "venture", "lead", "turnover"],
  turnover: ["eligibility", "joint", "venture", "financial"],
  tax: ["ntn", "atl", "fbr", "taxpayer", "gst"],
  submit: ["submission", "submitted", "upload", "epads", "portal", "envelope", "sealed"],
  submission: ["submitted", "upload", "epads", "portal", "envelope", "closing"],
  apply: ["submission", "submitted", "upload", "portal", "eligibility"],
  kahan: ["portal", "epads", "location", "address", "islamabad", "lahore", "karachi", "peshawar"],
  kaise: ["submission", "submitted", "upload", "portal", "envelope", "method"],
  bhejna: ["submission", "submitted", "upload", "portal", "sealed"],
  deadline: ["closing", "closing_datetime", "date", "time", "later", "opening"],
  closing: ["deadline", "closing_datetime", "date", "time", "later", "opening"],
  due: ["deadline", "closing_datetime", "date", "later"],
  last: ["deadline", "closing_datetime", "date", "later"],
  kab: ["deadline", "closing", "date", "time", "opening", "prebid"],
  waqt: ["time", "pkt", "deadline", "opening"],
  opening: ["technical", "financial", "date", "time", "envelope"],
  prebid: ["pre-bid", "clarification", "meeting"],
  warranty: ["support", "oem", "sla", "maintenance", "performance"],
  support: ["warranty", "oem", "sla", "maintenance", "local"],
  sla: ["support", "warranty", "maintenance", "certified"],
  fund: ["funding", "financed", "psdp", "credit", "grant", "budget"],
  funding: ["financed", "psdp", "credit", "grant", "budget"],
  budget: ["funding", "financed", "estimated", "value", "psdp"],
  grant: ["funding", "financed", "world", "bank", "credit"],
  specs: ["specifications", "technical", "throughput", "minimum", "boq", "requirements"],
  technical: ["specifications", "requirements", "throughput", "envelope", "boq"],
  scope: ["specifications", "technical", "requirements", "supply", "deployment", "boq"],
  boq: ["schedule", "items", "quantity", "specifications", "annex"],
  items: ["boq", "schedule", "supply", "equipment", "specifications"],
  quantity: ["boq", "schedule", "terminals", "units", "items"],
  corrigendum: ["extended", "extension", "changed", "update", "amendment"],
  extension: ["corrigendum", "extended", "deadline"],
  update: ["corrigendum", "extended", "changed"],
  value: ["estimated", "budget"],
  cost: ["fee", "estimated", "value", "budget"],
  duration: ["validity", "period", "schedule"],
  validity: ["security", "performance", "period"],
};

function expandQueryTokens(query: string): { baseTokens: string[]; expandedTokens: string[] } {
  const rawTokens = query
    .toLowerCase()
    .replace(/pre-bid/g, "prebid")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const nonGeneric = rawTokens.filter((t) => t !== "bid" && t !== "bids");
  const baseTokens = nonGeneric.length > 0 ? nonGeneric : rawTokens;
  const expanded = new Set<string>(baseTokens);

  for (const token of baseTokens) {
    const syns = QUERY_SYNONYMS[token];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return { baseTokens, expandedTokens: Array.from(expanded) };
}

function scoreChunksBM25(chunks: DocumentPageChunk[], query: string): DocumentPageChunk[] {
  const { baseTokens, expandedTokens } = expandQueryTokens(query);
  if (expandedTokens.length === 0) return [];

  const scored = chunks
    .map((chunk) => {
      const sectionLower = chunk.section.toLowerCase();
      const hay = `${sectionLower} ${chunk.text.toLowerCase()} ${chunk.documentName.toLowerCase()}`;
      let score = 0;

      for (const token of baseTokens) {
        const stem = token.length >= 5 ? token.slice(0, 5) : token;
        const matches = hay.split(stem).length - 1;
        if (matches > 0) {
          score += 2 + Math.log(1 + matches);
          if (sectionLower.includes(stem)) score += 2.0;
        }
      }

      for (const token of expandedTokens) {
        if (baseTokens.includes(token)) continue;
        const stem = token.length >= 5 ? token.slice(0, 5) : token;
        const matches = hay.split(stem).length - 1;
        if (matches > 0) {
          score += 0.85 + 0.4 * Math.log(1 + matches);
          if (sectionLower.includes(stem)) score += 0.9;
        }
      }
      return { chunk, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 4).map((entry) => entry.chunk);
}

function matchExtractedFields(opp: TenderOpportunity, query: string) {
  const { baseTokens, expandedTokens } = expandQueryTokens(query);
  if (expandedTokens.length === 0) return [];

  return opp.extractedFields
    .filter((f) => f.value)
    .map((f) => {
      const hay = `${f.field} ${f.label} ${f.value ?? ""} ${f.sentence ?? ""}`.toLowerCase();
      let directHits = 0;
      let score = 0;
      for (const token of baseTokens) {
        const stem = token.length >= 5 ? token.slice(0, 5) : token;
        if (hay.includes(stem)) {
          directHits += 1;
          score += 3.0;
        }
      }
      for (const token of expandedTokens) {
        if (baseTokens.includes(token)) continue;
        const stem = token.length >= 5 ? token.slice(0, 5) : token;
        if (hay.includes(stem)) score += 0.9;
      }
      return { field: f, score, directHits };
    })
    .filter((x) => x.directHits > 0 || x.score >= 1.8)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.field);
}

const OUT_OF_SCOPE_PATTERN =
  /\b(weather|forecast|temperature|cricket|football|soccer|score|recipe|cook|biryani|movie|netflix|song|music|joke|stock market|bitcoin|crypto|president|prime minister|tokyo|london|paris|new york|capital of|math|homework|python code|javascript)\b/i;

function isConversationalOrGeneralTenderQuery(query: string): boolean {
  const qLower = query.toLowerCase();
  if (OUT_OF_SCOPE_PATTERN.test(qLower)) return false;
  return (
    /\b(hi|hello|hey|salam|assalam|help|summary|summarize|overview|about|scope|details|explain|describe|tell me|everything|key|important|requirements|apply|qualify|worth|risk|checklist|process|steps|batao|batayein|tafseel|kya|kaise|kab|kahan|kitni|kitna|chahiye|tender|notice|bid|document|docs)\b/.test(
      qLower
    ) || query.trim().length <= 45
  );
}

async function runResearchPipeline(opp: TenderOpportunity): Promise<void> {
  const oppId = opp.id;
  const run = analysisRuns.get(oppId) ?? defaultRunState(oppId);
  analysisRuns.set(oppId, run);
  cancelFlags.set(oppId, false);
  explicitlyCleaned.delete(oppId);

  const checkCancelled = (): boolean => Boolean(cancelFlags.get(oppId));

  try {
    const sessionId = `sess_${crypto.randomBytes(6).toString("hex")}`;
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;

    run.status = "running";
    run.stage = "Deduplicating & indexing document pages";
    run.session_id = sessionId;
    run.session_expires_at = new Date(expiresAt).toISOString();
    run.started_at = new Date(now).toISOString();
    run.completed_at = null;
    run.notes = [];

    const seenHashes = new Set<string>();
    const docResults: AnalysisRunState["documents"] = [];
    const notes: string[] = [];
    const warnings: string[] = [];
    let processedCount = 0;

    for (const doc of opp.documents) {
      if (doc.accessState === "captcha_gated") {
        docResults.push({
          filename: doc.filename,
          status: "skipped (captcha gated)",
          pages: 0,
        });
        warnings.push(`${doc.filename}: portal requires interactive captcha; not bypassed.`);
        continue;
      }
      if (doc.sha256 && seenHashes.has(doc.sha256)) {
        docResults.push({
          filename: doc.filename,
          status: "duplicate skipped",
          pages: 0,
          duplicateSkipped: true,
        });
        notes.push(
          `Duplicate document skipped: ${doc.filename} matches ${doc.duplicateOf ?? "earlier attachment"}.`
        );
        continue;
      }
      if (doc.sha256) seenHashes.add(doc.sha256);
      if (doc.warnings && doc.warnings.length > 0) {
        warnings.push(...doc.warnings);
      }
      processedCount += 1;
      docResults.push({
        filename: doc.filename,
        status: doc.extractionStatus,
        pages: doc.pageCount,
      });
    }

    const liveDetail = await fetchLiveDetailChunks(opp);
    const sessionChunks = liveDetail.chunks;
    notes.push(...liveDetail.extraNotes);

    // Re-sync documents/fields if live detail enrichment discovered attachments
    if (opp.documents.length > docResults.length) {
      for (const doc of opp.documents.slice(docResults.length)) {
        processedCount += 1;
        docResults.push({
          filename: doc.filename,
          status: doc.extractionStatus,
          pages: doc.pageCount,
        });
      }
    }

    run.documents = docResults;
    run.notes = notes;
    run.fields = buildDeterministicFields(opp);
    run.research = {
      pages_discovered: Math.max(1, sessionChunks.length),
      documents_discovered: opp.documents.length,
      documents_processed: processedCount,
      tables_extracted: opp.documents.some((d) => d.format === "XLSX") ? 1 : 0,
      tool_calls: 3,
      errors: [],
      warnings,
    };

    if (checkCancelled()) {
      markCancelled(oppId);
      return;
    }

    activeSessions.set(oppId, {
      sessionId,
      opportunityId: oppId,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
      chunks: sessionChunks,
      notes,
    });

    run.provider_mode = "deterministic";
    run.summary = buildDeterministicSummary(opp);
    run.fields = buildDeterministicFields(opp);
    run.research.tool_calls += 1;
    run.status = "ready";
    run.stage = "Research session ready";
    run.completed_at = new Date().toISOString();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed";
    run.status = "failed";
    run.stage = "Failed";
    run.research.errors.push(message);
    run.completed_at = new Date().toISOString();
  }
}

function markCancelled(oppId: number): void {
  activeSessions.delete(oppId);
  const run = analysisRuns.get(oppId);
  if (run) {
    run.status = "cancelled";
    run.stage = "Cancelled by user";
    run.session_id = null;
    run.session_expires_at = null;
    run.completed_at = new Date().toISOString();
  }
}

function buildDeterministicSummary(opp: TenderOpportunity): string {
  if (opp.pageChunks.length === 0) {
    return `No downloadable document pages were available for ${opp.referenceNumber ?? opp.externalId}. Review the official source portal directly for attachments.`;
  }
  const docCount = opp.documents.filter((d) => d.extractionStatus === "extracted").length;
  const pageTotal = opp.documents.reduce((acc, d) => acc + d.pageCount, 0);
  return `Extracted ${opp.pageChunks.length} indexed sections across ${docCount} document(s) (${pageTotal} total pages) for ${opp.organization}. Deadline is ${opp.deadline ?? "unspecified"} (${opp.procurementType}).`;
}

function buildDeterministicFields(opp: TenderOpportunity): AnalysisFieldResult[] {
  if (opp.extractedFields.length === 0) {
    return [
      {
        key: "documents_status",
        label: "Document Coverage",
        value: "NOT_FOUND — No extracted document pages available",
        status: "not_found",
      },
    ];
  }
  return opp.extractedFields.map((f) => ({
    key: f.field,
    label: f.label,
    value: f.value ?? "NOT_FOUND",
    status: f.value ? "verified" : "not_found",
    citation:
      f.value && f.documentName && f.pageNumber && f.sentence
        ? {
            documentName: f.documentName,
            pageNumber: f.pageNumber,
            quote: f.sentence,
          }
        : undefined,
  }));
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json());

  // Trigger non-blocking background refresh on server boot
  void syncLiveOpportunities(false).catch(() => {});

  app.get("/api/health", (_req, res) => {
    cleanupExpiredSessions();
    const activeSourcesCount = REGISTERED_SOURCES.filter((src) =>
      opportunities.some((o) => o.sourceId === src.id)
    ).length;
    res.json({
      status: "ok",
      opportunities_count: opportunities.length,
      sources_count: activeSourcesCount,
      active_research_sessions: activeSessions.size,
      gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      last_synced_at: lastSyncedAt,
    });
  });

  app.post("/api/sources/sync", async (_req, res) => {
    try {
      const result = await syncLiveOpportunities(true);
      res.json({
        synced: true,
        opportunities_count: result.count,
        last_synced_at: lastSyncedAt,
        source_stats: result.sourceStats,
      });
    } catch (err) {
      res.status(502).json({
        synced: false,
        error: err instanceof Error ? err.message : "Live portal sync failed",
      });
    }
  });

  app.get("/api/opportunities", (req, res) => {
    const filters: FilterState = {
      q: typeof req.query.q === "string" ? req.query.q : "",
      buyer: typeof req.query.buyer === "string" ? req.query.buyer : "",
      status:
        req.query.status === "open" ||
        req.query.status === "closing" ||
        req.query.status === "closed" ||
        req.query.status === "all"
          ? req.query.status
          : "open",
      industry: typeof req.query.industry === "string" ? req.query.industry : "",
      province: typeof req.query.province === "string" ? req.query.province : "",
      city: typeof req.query.city === "string" ? req.query.city : "",
      sourceId: typeof req.query.source_id === "string" ? req.query.source_id : "",
      category: typeof req.query.category === "string" ? req.query.category : "",
      department: typeof req.query.department === "string" ? req.query.department : "",
      procurementType: typeof req.query.type === "string" ? req.query.type : "",
      exclude:
        typeof req.query.exclude === "string" && req.query.exclude.trim()
          ? req.query.exclude.split(",").map((s) => s.trim())
          : [],
      hasDocsOnly: req.query.has_docs === "true",
      sort: req.query.sort === "newest" ? "newest" : "closing_soon",
    };

    const results = filterOpportunities(opportunities, filters);
    res.json({
      total: results.length,
      items: results,
    });
  });

  app.post("/api/opportunities/query", (req, res) => {
    const filters: FilterState = {
      q: String(req.body?.q ?? ""),
      buyer: String(req.body?.buyer ?? ""),
      status: req.body?.status ?? "open",
      industry: String(req.body?.industry ?? ""),
      province: String(req.body?.province ?? ""),
      city: String(req.body?.city ?? ""),
      sourceId: String(req.body?.sourceId ?? ""),
      category: String(req.body?.category ?? ""),
      department: String(req.body?.department ?? ""),
      procurementType: String(req.body?.procurementType ?? req.body?.type ?? ""),
      exclude: Array.isArray(req.body?.exclude) ? req.body.exclude : [],
      hasDocsOnly: Boolean(req.body?.hasDocsOnly),
      sort: req.body?.sort === "newest" ? "newest" : "closing_soon",
    };
    const results = filterOpportunities(opportunities, filters);
    res.json({ total: results.length, items: results });
  });

  app.get("/api/opportunities/:id", (req, res) => {
    const id = Number(req.params.id);
    const opp = opportunities.find((o) => o.id === id);
    if (!opp) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    res.json(opp);
  });

  app.post("/api/opportunities/:id/sector-correction", (req, res) => {
    const id = Number(req.params.id);
    const opp = opportunities.find((o) => o.id === id);
    if (!opp) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    const nextSector = String(req.body?.sector ?? "").trim() as IndustrySector;
    if (!nextSector) {
      res.status(422).json({ error: "sector is required" });
      return;
    }
    const oldSector = opp.sector;
    opp.sector = nextSector;
    opp.sectorSource = "user";
    opp.changes.unshift({
      id: `chg-sector-${Date.now()}`,
      changedAt: new Date().toISOString(),
      field: "sector",
      previousValue: oldSector,
      newValue: nextSector,
      note: "User industry correction recorded (preserved against reclassification).",
    });
    res.json({
      opportunity_id: id,
      previous_sector: oldSector,
      sector: opp.sector,
      sector_source: opp.sectorSource,
    });
  });

  app.get("/api/sources", (_req, res) => {
    const syncedTime = lastSyncedAt ?? new Date().toISOString();
    const activeSources = REGISTERED_SOURCES.map((src) => {
      const matching = opportunities.filter((o) => o.sourceId === src.id);
      const withDocs = matching.filter((o) =>
        o.documents.some((d) => d.accessState === "available")
      );
      return {
        ...src,
        lastCrawledAt: syncedTime,
        lastSuccessfulAt: syncedTime,
        tenderCount: matching.length,
        documentsWithLinks: withDocs.length,
      };
    }).filter((src) => src.tenderCount > 0);
    res.json({ items: activeSources });
  });

  app.get("/api/coverage", (_req, res) => {
    res.json({ items: REQUESTED_SOURCE_COVERAGE });
  });

  app.get("/api/alerts", (_req, res) => {
    const filtered = filterAlertsByPreferences(alerts, savedPreferences);
    res.json({
      preferences: savedPreferences,
      items: filtered,
      total_unfiltered: alerts.length,
    });
  });

  app.put("/api/profiles/preferences", (req, res) => {
    savedPreferences = {
      sectors: Array.isArray(req.body?.sectors) ? req.body.sectors : [],
      sourceIds: Array.isArray(req.body?.sourceIds) ? req.body.sourceIds : [],
      buyers: Array.isArray(req.body?.buyers) ? req.body.buyers : [],
      excludeWords: Array.isArray(req.body?.excludeWords) ? req.body.excludeWords : [],
    };
    const filtered = filterAlertsByPreferences(alerts, savedPreferences);
    res.json({
      preferences: savedPreferences,
      matching_alerts: filtered.length,
    });
  });

  // --- On-Demand Temporary Research & Citation Chat Endpoints ---
  app.post("/api/opportunities/:id/analysis", async (req, res) => {
    cleanupExpiredSessions();
    const id = Number(req.params.id);
    const opp = opportunities.find((o) => o.id === id);
    if (!opp) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }

    const existing = analysisRuns.get(id);
    if (existing && (existing.status === "queued" || existing.status === "running")) {
      res.status(202).json({ opportunity_id: id, status: existing.status, started: false });
      return;
    }

    const run = defaultRunState(id);
    run.status = "queued";
    run.stage = "Queued for temporary research";
    analysisRuns.set(id, run);

    await runResearchPipeline(opp);
    res.status(202).json({ opportunity_id: id, status: "ready", started: true });
  });

  app.get("/api/opportunities/:id/analysis/run", (req, res) => {
    cleanupExpiredSessions();
    const id = Number(req.params.id);
    const opp = opportunities.find((o) => o.id === id);
    if (!opp) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }
    const run = analysisRuns.get(id) ?? defaultRunState(id);
    res.json(run);
  });

  app.post("/api/opportunities/:id/analysis/cancel", (req, res) => {
    const id = Number(req.params.id);
    const run = analysisRuns.get(id);
    if (!run) {
      res.status(404).json({ error: "No analysis run found" });
      return;
    }
    if (run.status === "queued") {
      markCancelled(id);
      res.json({ opportunity_id: id, status: "cancelled" });
      return;
    }
    if (run.status === "running") {
      cancelFlags.set(id, true);
      res.json({ opportunity_id: id, status: "cancelling" });
      return;
    }
    res.json({ opportunity_id: id, status: run.status });
  });

  app.post("/api/opportunities/:id/analysis/cleanup", (req, res) => {
    const id = Number(req.params.id);
    activeSessions.delete(id);
    explicitlyCleaned.add(id);
    const run = analysisRuns.get(id);
    if (run) {
      run.session_id = null;
      run.session_expires_at = null;
      run.stage = "Temporary session cleared";
      if (run.status === "ready") {
        run.status = "idle";
        run.summary = null;
        run.fields = [];
      }
    }
    res.json({ opportunity_id: id, cleaned: true });
  });

  app.post("/api/opportunities/:id/analysis/gemini", async (req, res) => {
    const id = Number(req.params.id);
    const opp = opportunities.find((o) => o.id === id);
    const run = analysisRuns.get(id);
    if (!opp || !run || run.status !== "ready") {
      res.status(400).json({ error: "Run document extraction first" });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: "Gemini API key is not configured on the server" });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const evidenceText = opp.pageChunks
        .slice(0, 8)
        .map((c) => `[${c.documentName} | p.${c.pageNumber} | ${c.section}]\n${c.text}`)
        .join("\n\n");

      const interaction = await ai.interactions.create(
        {
          model: "gemini-4-hydrogen",
          system_instruction:
            "Summarize ONLY facts explicitly grounded in the provided tender document excerpts in 2 concise sentences.",
          input: `Tender: ${opp.title}\nBuyer: ${opp.organization}\n\nExcerpts:\n${evidenceText}`,
          generation_config: { thinking_level: "low" },
          store: false,
        },
        { signal: controller.signal }
      );
      if (interaction.output_text?.trim()) {
        run.summary = interaction.output_text.trim();
        run.provider_mode = "gemini";
      }
      res.json(run);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gemini request timed out or failed";
      res.status(502).json({ error: "upstream_ai_error", message });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post("/api/opportunities/:id/chat", async (req, res) => {
    cleanupExpiredSessions();
    const id = Number(req.params.id);
    const question = String(req.body?.question ?? "").trim();
    const useGemini = Boolean(req.body?.useGemini);
    if (!question) {
      res.status(422).json({ error: "Question is required" });
      return;
    }

    const opp = opportunities.find((o) => o.id === id);
    if (!opp) {
      res.status(404).json({ error: "Opportunity not found" });
      return;
    }

    let session = activeSessions.get(id);
    // Serverless-safe auto-hydration when a cold Vercel Lambda handles /chat before /analysis hits the same worker
    if ((!session || session.expiresAt <= Date.now()) && !explicitlyCleaned.has(id)) {
      await runResearchPipeline(opp);
      session = activeSessions.get(id);
    }

    if (!session || session.expiresAt <= Date.now()) {
      activeSessions.delete(id);
      res.status(410).json({
        error: "session_expired",
        message:
          "This analysis session has expired. Click Analyze Tender again to reload document pages.",
      });
      return;
    }

    // Refresh inactivity TTL on activity
    session.expiresAt = Date.now() + SESSION_TTL_MS;
    const run = analysisRuns.get(id);
    if (run) {
      run.session_expires_at = new Date(session.expiresAt).toISOString();
    }

    const qLower = question.toLowerCase();
    const isOutOfScope = OUT_OF_SCOPE_PATTERN.test(qLower);
    const matchedChunks = isOutOfScope ? [] : scoreChunksBM25(session.chunks, question);
    const matchedFields = isOutOfScope ? [] : matchExtractedFields(opp, question);

    const citations: ChatCitation[] = matchedChunks.map((c) => ({
      documentName: c.documentName,
      sourceUrl: c.sourceUrl,
      pageNumber: c.pageNumber,
      section: c.section,
      quote: c.text,
    }));

    for (const mf of matchedFields) {
      if (
        mf.documentName &&
        mf.pageNumber &&
        mf.sentence &&
        !citations.some(
          (c) => c.documentName === mf.documentName && c.pageNumber === mf.pageNumber
        )
      ) {
        const docUrl =
          opp.documents.find((d) => d.filename === mf.documentName)?.sourceUrl ?? opp.sourceUrl;
        citations.push({
          documentName: mf.documentName,
          sourceUrl: docUrl,
          pageNumber: mf.pageNumber,
          section: mf.label,
          quote: mf.sentence,
        });
      }
    }

    if (useGemini && !isOutOfScope) {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "upstream_ai_error",
          message: "Gemini API key is not configured.",
        });
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const contextChunks =
          matchedChunks.length > 0 ? matchedChunks : session.chunks.slice(0, 4);
        const evidenceBlock = contextChunks
          .map((c) => `[${c.documentName}, Page ${c.pageNumber} — ${c.section}]\n${c.text}`)
          .join("\n\n");
        const fieldSummary = opp.extractedFields
          .filter((f) => f.value)
          .map((f) => `${f.label}: ${f.value}`)
          .join("\n");

        const interaction = await ai.interactions.create(
          {
            model: "gemini-4-hydrogen",
            system_instruction:
              "You are TenderScout Assistant. Answer the user's question (in English or Roman Urdu if asked in Roman Urdu) using ONLY facts explicitly grounded in the tender metadata, extracted fields, and document excerpts provided. Cite document names and page numbers when quoting clauses. If an asked fact is outside this tender, state clearly that it is not in the tender documents.",
            input: `Tender: ${opp.title}\nBuyer: ${opp.organization}\nDeadline: ${opp.deadline ?? "Unspecified"} ${opp.deadlineTime ?? ""}\nLocation: ${opp.location}, ${opp.province}\nProcurement Type: ${opp.procurementType}\nDescription: ${opp.description}\n\nExtracted Fields:\n${fieldSummary}\n\nExcerpts:\n${evidenceBlock}\n\nUser Question: ${question}`,
            generation_config: { thinking_level: "low" },
            store: false,
          },
          { signal: controller.signal }
        );

        res.json({
          answer: interaction.output_text?.trim() || "Unable to produce a grounded answer.",
          citations: citations.slice(0, 4),
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Gemini chat call failed";
        res.status(502).json({ error: "upstream_ai_error", message });
        return;
      } finally {
        clearTimeout(timer);
      }
    }

    if (matchedChunks.length === 0 && matchedFields.length === 0) {
      if (/\b(hi|hello|hey|salam|assalam|help|what can you do)\b/.test(qLower)) {
        res.json({
          answer: `Assalam-o-Alaikum! I am the TenderScout Assistant for "${opp.title}" (${opp.sourceName}). Ask any question in English or Roman Urdu about the deadline, bid security, document fee, eligibility, JV/turnover, technical specs, funding, or submission process.`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(summary|summarize|overview|about|scope|details|tafseel|batao|explain)\b/.test(qLower)) {
        const keyTerms = opp.extractedFields
          .filter((f) => f.value && f.field !== "reference_number")
          .slice(0, 4)
          .map((f) => `${f.label}: ${f.value}`)
          .join(" · ");
        res.json({
          answer: `${opp.title} — ${opp.description} Issued by ${opp.organization} via ${opp.sourceName} (Ref: ${opp.referenceNumber ?? opp.externalId}). Deadline: ${opp.deadline ?? "Unspecified"}${opp.deadlineTime ? ` at ${opp.deadlineTime}` : ""}.${keyTerms ? ` Key terms: ${keyTerms}.` : ""}`,
          citations: session.chunks.slice(0, 2).map((c) => ({
            documentName: c.documentName,
            sourceUrl: c.sourceUrl,
            pageNumber: c.pageNumber,
            section: c.section,
            quote: c.text,
          })),
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(deadline|closing|due|last date|kab|waqt|when)\b/.test(qLower)) {
        res.json({
          answer: `The submission deadline is ${opp.deadline ?? "not specified"}${opp.deadlineTime ? ` at ${opp.deadlineTime}` : ""} (Published: ${opp.publishedAt}).`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(buyer|agency|organization|department|procuring|who|kisne)\b/.test(qLower)) {
        res.json({
          answer: `Procuring entity: ${opp.organization} (${opp.department}), located in ${opp.location}, ${opp.province}.`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(location|city|province|address|kahan)\b/.test(qLower)) {
        res.json({
          answer: `This procurement is for ${opp.location}, ${opp.province} (${opp.organization} — ${opp.department}).`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(reference|ref|tender id|number)\b/.test(qLower)) {
        res.json({
          answer: `Reference Number: ${opp.referenceNumber ?? opp.externalId} on ${opp.sourceName}.`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(category|sector|industry|type|procurement|method)\b/.test(qLower)) {
        res.json({
          answer: `Industry: ${opp.sector}${opp.secondarySector ? ` / ${opp.secondarySector}` : ""} · Category: ${opp.category} · Method: ${opp.procurementType}.`,
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(corrigendum|change|changes|update|extension|extended|amendment)\b/.test(qLower)) {
        res.json({
          answer:
            opp.changes.length > 0
              ? opp.changes
                  .map((c) => `${c.field}: ${c.previousValue ?? "—"} → ${c.newValue ?? "—"} (${c.note})`)
                  .join(" ")
              : "No corrigenda or deadline amendments have been recorded for this tender.",
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }
      if (/\b(document|documents|pdf|file|files|attachment|xlsx)\b/.test(qLower)) {
        const names = opp.documents.map((d) => `${d.filename} (${d.pageCount} pages)`).join(", ");
        res.json({
          answer:
            opp.documents.length > 0
              ? `Attached documents: ${names}. Ask any specific question about bid security, fees, eligibility, specs, or submission to inspect clauses inside their pages.`
              : "No downloadable documents are attached to this notice.",
          citations: [],
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }

      if (!isOutOfScope && isConversationalOrGeneralTenderQuery(question)) {
        const keyHighlights = opp.extractedFields
          .filter((f) => f.value)
          .slice(0, 5)
          .map((f) => `${f.label}: ${f.value}`)
          .join(" | ");
        const fallbackChunks = session.chunks.slice(0, 2);
        res.json({
          answer: `For "${opp.title}" (${opp.organization}, Ref ${opp.referenceNumber ?? opp.externalId}): ${opp.description} Closing: ${opp.deadline ?? "Unspecified"}${opp.deadlineTime ? ` at ${opp.deadlineTime}` : ""} (${opp.procurementType}).${keyHighlights ? ` Verified details — ${keyHighlights}.` : ""}`,
          citations: fallbackChunks.map((c) => ({
            documentName: c.documentName,
            sourceUrl: c.sourceUrl,
            pageNumber: c.pageNumber,
            section: c.section,
            quote: c.text,
          })),
          refused: false,
          session_expires_at: new Date(session.expiresAt).toISOString(),
        });
        return;
      }

      res.json({
        answer:
          "That question falls outside this tender's extracted documents and notice details. Ask about this tender's deadline, bid security, document fee, eligibility, technical specs, funding, or submission steps.",
        citations: [],
        refused: true,
        session_expires_at: new Date(session.expiresAt).toISOString(),
      });
      return;
    }

    const parts: string[] = [];
    if (matchedFields.length > 0) {
      const topFields = matchedFields.slice(0, 2).map((f) => `${f.label}: ${f.value}`);
      parts.push(topFields.join(" · "));
    }
    if (matchedChunks.length > 0) {
      const top = matchedChunks[0];
      parts.push(`From ${top.documentName} (Page ${top.pageNumber}, ${top.section}): "${top.text}"`);
      if (
        matchedChunks.length > 1 &&
        matchedChunks[1].pageNumber !== top.pageNumber &&
        matchedFields.length === 0
      ) {
        const second = matchedChunks[1];
        parts.push(
          `Also see ${second.documentName} (Page ${second.pageNumber}, ${second.section}): "${second.text}"`
        );
      }
    }

    res.json({
      answer: parts.join(" — "),
      citations: citations.slice(0, 4),
      refused: false,
      session_expires_at: new Date(session.expiresAt).toISOString(),
    });
  });

  return app;
}
