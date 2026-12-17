import React, { useState } from "react";
import { ArrowLeft, Bookmark, ExternalLink, FileText, Lock } from "lucide-react";
import { cleanBuyerName, daysUntilDeadline, getTenderStatus } from "../shared/filters.js";
import { TenderOpportunity } from "../shared/types.js";
import { AiAssistPanel } from "./AiAssistPanel.js";

interface TenderDetailViewProps {
  tender: TenderOpportunity;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: (id: number) => void;
}

export const TenderDetailView: React.FC<TenderDetailViewProps> = ({
  tender,
  isSaved,
  onBack,
  onToggleSave,
}) => {
  const [expandedField, setExpandedField] = useState<string | null>(null);

  const buyer = cleanBuyerName(tender.organization);
  const status = getTenderStatus(tender.deadline);
  const daysLeft = daysUntilDeadline(tender.deadline);

  return (
    <div className="space-y-6">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <span>Back to Tenders</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onToggleSave(tender.id)}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
              isSaved
                ? "border-teal-700 bg-teal-50 text-teal-800"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Bookmark className="h-4 w-4" fill={isSaved ? "currentColor" : "none"} />
            <span>{isSaved ? "Saved" : "Save"}</span>
          </button>

          <a
            href={tender.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={tender.sourceUrl}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <span>Open Exact Notice</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Tender Details, Provenance Fields, Documents, History */}
        <div className="space-y-6 lg:col-span-8">
          {/* Primary Notice Overview */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">{tender.sourceName}</span>
              <span aria-hidden="true">·</span>
              <span>{tender.location}, {tender.province}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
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
              </span>
            </div>

            <h1 className="mt-2 font-display text-xl font-bold leading-snug text-slate-950 sm:text-2xl text-balance">
              {tender.title}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-slate-700">{tender.description}</p>

            {/* Core Metadata Grid */}
            <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">Procuring Entity</dt>
                <dd className="mt-1 text-sm font-semibold text-slate-900">{buyer}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Reference Number</dt>
                <dd className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
                  {tender.referenceNumber ?? "Not stated"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Closing Date</dt>
                <dd className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
                  {tender.deadline ?? "Unspecified"}
                  {tender.deadlineTime ? ` · ${tender.deadlineTime}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Published Date</dt>
                <dd className="mt-1 font-mono text-sm text-slate-800 tabular-nums">
                  {tender.publishedAt}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Procurement Type</dt>
                <dd className="mt-1 text-sm text-slate-800">{tender.procurementType}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Industry Classification</dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {tender.sector}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-medium text-slate-500">
                  Picked From (Exact Source URL)
                </dt>
                <dd className="mt-1">
                  <a
                    href={tender.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1.5 break-all font-mono text-xs font-medium text-teal-800 hover:underline"
                  >
                    <span>{tender.sourceUrl}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            </dl>
          </section>

          {/* Extracted Fields with Page & Sentence Provenance */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
              <h2 className="font-display text-base font-semibold text-slate-950">
                Extracted Fields & Provenance
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Values extracted directly from tender PDFs. Unstated fields remain blank and are never guessed.
              </p>
            </div>

            {tender.extractedFields.length === 0 ? (
              <div className="px-6 py-8 text-xs text-slate-500">
                No extracted document text is available for field-level provenance on this notice.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tender.extractedFields.map((field) => {
                  const isExpanded = expandedField === field.field;
                  const matchingDoc = field.documentName
                    ? tender.documents.find((d) => d.filename === field.documentName)
                    : undefined;
                  const fieldSourceUrl = matchingDoc?.sourceUrl ?? tender.sourceUrl;
                  return (
                    <div key={field.field} className="px-5 py-3.5 sm:px-6">
                      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                        <div>
                          <div className="text-xs font-medium text-slate-500">{field.label}</div>
                          <div className="mt-0.5 text-sm font-medium text-slate-900">
                            {field.value ?? (
                              <span className="font-normal text-slate-400">
                                Not stated in documents
                              </span>
                            )}
                          </div>
                        </div>

                        {field.documentName && field.pageNumber && (
                          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                            <span className="font-mono tabular-nums">
                              {field.documentName} · p.{field.pageNumber}
                            </span>
                            <span className="font-mono tabular-nums text-slate-400">
                              {Math.round(field.confidence * 100)}%
                            </span>
                            {field.sentence && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedField(isExpanded ? null : field.field)
                                }
                                className="font-medium text-teal-800 hover:underline"
                              >
                                {isExpanded ? "Hide quote" : "View source"}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {isExpanded && field.sentence && (
                        <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                          <div className="italic">“{field.sentence}”</div>
                          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 not-italic">
                            <span className="font-mono text-[11px] text-slate-500">
                              {field.documentName} · Page {field.pageNumber}
                            </span>
                            <a
                              href={fieldSourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800 hover:underline"
                            >
                              <span>Open source document</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Documents List */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
              <h2 className="font-display text-base font-semibold text-slate-950">
                Portal Documents ({tender.documents.length})
              </h2>
            </div>

            {tender.documents.length === 0 ? (
              <div className="px-6 py-8 text-xs text-slate-500">
                The source portal did not publish downloadable document links on this notice.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {tender.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div className="flex items-start gap-3">
                      {doc.accessState === "captcha_gated" ? (
                        <Lock className="mt-0.5 h-4 w-4 text-amber-600 shrink-0" />
                      ) : (
                        <FileText className="mt-0.5 h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-slate-900">{doc.filename}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
                          <span>{doc.format}</span>
                          <span aria-hidden="true">·</span>
                          <span>{doc.sizeLabel}</span>
                          {doc.pageCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{doc.pageCount} pages</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {doc.duplicateOf
                              ? `Duplicate of ${doc.duplicateOf}`
                              : doc.extractionStatus === "extracted"
                                ? `Extracted (${doc.extractionMethod})`
                                : doc.accessState === "captcha_gated"
                                  ? "Captcha gated on portal"
                                  : doc.extractionStatus}
                          </span>
                        </div>
                      </div>
                    </div>

                    <a
                      href={doc.accessState === "captcha_gated" ? tender.sourceUrl : doc.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={doc.accessState === "captcha_gated" ? tender.sourceUrl : doc.sourceUrl}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50 hover:text-teal-800 whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <span>
                        {doc.accessState === "captcha_gated"
                          ? "Verify on Portal"
                          : "Open Source File"}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Change History / Corrigenda */}
          {tender.changes.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
                <h2 className="font-display text-base font-semibold text-slate-950">
                  Update & Corrigendum History
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {tender.changes.map((chg) => (
                  <div key={chg.id} className="px-5 py-3.5 text-xs sm:px-6">
                    <div className="flex items-center justify-between gap-2 text-slate-500">
                      <span className="font-semibold text-slate-800">{chg.field}</span>
                      <span className="font-mono tabular-nums">
                        {new Date(chg.changedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-700">
                      {chg.previousValue} → <span className="font-semibold">{chg.newValue}</span>
                    </div>
                    <div className="mt-0.5 text-slate-500">{chg.note}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right: Ephemeral Document Research & Q&A Panel */}
        <div className="lg:col-span-4 lg:sticky lg:top-20">
          <AiAssistPanel
            opportunityId={tender.id}
            hasDocuments={tender.documents.length > 0}
          />
        </div>
      </div>
    </div>
  );
};
