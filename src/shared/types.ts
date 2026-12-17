export type TenderStatus = "open" | "closing" | "closed";

export type IndustrySector =
  | "Information Technology"
  | "Construction & Civil Works"
  | "Healthcare & Medical"
  | "Energy & Power"
  | "Transport & Fleet"
  | "Supply & Logistics"
  | "Consultancy & Professional Services"
  | "Defense & Security"
  | "Other";

export interface ExtractedFieldProvenance {
  field:
    | "reference_number"
    | "closing_datetime"
    | "bid_security"
    | "document_fee"
    | "funding_source"
    | "submission_method"
    | "eligibility";
  label: string;
  value: string | null;
  documentName: string | null;
  pageNumber: number | null;
  sentence: string | null;
  method: "rule" | "llm_verified" | "not_found";
  confidence: number;
}

export interface DocumentPageChunk {
  id: string;
  documentName: string;
  sourceUrl: string;
  pageNumber: number;
  section: string;
  text: string;
}

export interface OpportunityDocument {
  id: string;
  filename: string;
  format: "PDF" | "DOCX" | "XLSX" | "HTML";
  sourceUrl: string;
  accessState: "available" | "captcha_gated" | "ajax_only" | "empty_response";
  extractionStatus: "extracted" | "pending" | "failed" | "skipped";
  extractionMethod: "text" | "ocr" | "none";
  pageCount: number;
  sizeLabel: string;
  sha256: string;
  duplicateOf?: string;
  warnings?: string[];
}

export interface OpportunityChange {
  id: string;
  changedAt: string;
  field: string;
  previousValue: string;
  newValue: string;
  note: string;
}

export interface TenderOpportunity {
  id: number;
  externalId: string;
  title: string;
  organization: string;
  referenceNumber: string | null;
  sourceId: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  deadline: string | null;
  deadlineTime: string | null;
  location: string;
  province: string;
  sector: IndustrySector;
  secondarySector: IndustrySector | null;
  sectorSource: "rule" | "user";
  category: string;
  department: string;
  procurementType: string;
  description: string;
  isPrimary: boolean;
  sourceCount: number;
  duplicateSources: string[];
  documents: OpportunityDocument[];
  extractedFields: ExtractedFieldProvenance[];
  changes: OpportunityChange[];
  pageChunks: DocumentPageChunk[];
}

export interface SourceHealth {
  id: string;
  name: string;
  baseUrl: string;
  status: "active" | "no_data" | "attention";
  tenderCount: number;
  lastCrawledAt: string;
  lastSuccessfulAt: string | null;
  consecutiveFailures: number;
  robotsVerdict: "allowed" | "no_robots_declared" | "chrome_fallback";
  detailEnrichment: boolean;
  documentsWithLinks: number;
  publicNote: string;
}

export interface RequestedSourceCoverage {
  requestedName: string;
  coverage: "Active" | "Login Required" | "Restricted" | "Not Tested" | "Active via Punjab eProcurement";
  reason: string;
  crawlable: boolean;
}

export interface TenderAlert {
  id: string;
  opportunityId: number;
  opportunityTitle: string;
  buyer: string;
  sourceId: string;
  sourceName: string;
  sector: IndustrySector;
  type: "new_match" | "deadline_approaching" | "opportunity_updated" | "corrigendum";
  message: string;
  createdAt: string;
  score: number;
  reasons: string[];
  read: boolean;
}

export interface FilterState {
  q: string;
  buyer: string;
  status: "all" | TenderStatus;
  industry: string;
  province: string;
  city: string;
  sourceId: string;
  category: string;
  department: string;
  procurementType: string;
  exclude: string[];
  hasDocsOnly: boolean;
  sort: "closing_soon" | "newest";
}

export interface SavedPreferences {
  sectors: string[];
  sourceIds: string[];
  buyers: string[];
  excludeWords: string[];
}

export interface ResearchProgress {
  pages_discovered: number;
  documents_discovered: number;
  documents_processed: number;
  tables_extracted: number;
  tool_calls: number;
  errors: string[];
  warnings: string[];
}

export interface AnalysisFieldResult {
  key: string;
  label: string;
  value: string;
  status: "verified" | "unverified_conflict" | "not_found";
  citation?: {
    documentName: string;
    pageNumber: number;
    quote: string;
  };
}

export interface AnalysisRunState {
  opportunity_id: number;
  status: "idle" | "queued" | "running" | "ready" | "cancelled" | "failed";
  stage: string;
  session_id: string | null;
  session_expires_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  summary: string | null;
  fields: AnalysisFieldResult[];
  notes: string[];
  documents: {
    filename: string;
    status: string;
    pages: number;
    duplicateSkipped?: boolean;
  }[];
  research: ResearchProgress;
  provider_mode: "gemini" | "deterministic";
}

export interface ChatCitation {
  documentName: string;
  sourceUrl: string;
  pageNumber: number;
  section: string;
  quote: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: ChatCitation[];
  refused?: boolean;
  createdAt: string;
}
