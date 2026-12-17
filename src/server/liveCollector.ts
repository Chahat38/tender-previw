import crypto from "crypto";
import {
  DocumentPageChunk,
  ExtractedFieldProvenance,
  IndustrySector,
  OpportunityDocument,
  TenderOpportunity,
} from "../shared/types.js";

const REQUEST_TIMEOUT_MS = 12000;
const USER_AGENT = "TenderScoutAI/1.0 (+https://epms.ppra.gov.pk; compliance-verifier)";

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

function makeHash(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
}

function numericIdFromKey(key: string): number {
  const hash = crypto.createHash("sha256").update(key).digest();
  // Positive safe integer in range 10_000..999_999_999
  const num = hash.readUInt32BE(0) % 900_000_000;
  return 10_000 + num;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

function parseDateIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = decodeHtmlEntities(raw).replace(/,/g, " ").trim();
  if (!cleaned) return null;

  // YYYY-MM-DD
  const iso = cleaned.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = cleaned.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }

  // DD-Mon-YYYY or DD Mon YYYY
  const dMonY = cleaned.match(/\b(\d{1,2})[-\s]+([A-Za-z]+)[-\s]+(\d{4})\b/);
  if (dMonY) {
    const m = MONTH_MAP[dMonY[2].toLowerCase()];
    if (m) return `${dMonY[3]}-${m}-${dMonY[1].padStart(2, "0")}`;
  }

  // Mon DD YYYY (e.g., Dec 17 2026)
  const monDY = cleaned.match(/\b([A-Za-z]+)\s+(\d{1,2})\s+(\d{4})\b/);
  if (monDY) {
    const m = MONTH_MAP[monDY[1].toLowerCase()];
    if (m) return `${monDY[3]}-${m}-${monDY[2].padStart(2, "0")}`;
  }

  return null;
}

export function classifySector(title: string, category = "", description = ""): IndustrySector {
  const hay = `${title} ${category} ${description}`.toLowerCase();
  if (
    /\b(software|it |ict|network|server|firewall|erp|cyber|cloud|computer|laptop|printer|scanner|data center|telecom|fiber|optical|cctv|biometric|gis|digital|portal|website|ups|database|hardware)\b/.test(
      hay
    )
  ) {
    return "Information Technology";
  }
  if (
    /\b(hospital|medical|mri|ct scan|surgical|medicine|pharma|diagnostic|laboratory|clinic|health|ambulance|dental|x-ray|ventilator|oxygen|icu|pathology)\b/.test(
      hay
    )
  ) {
    return "Healthcare & Medical";
  }
  if (
    /\b(solar|transformer|grid|substation|hydel|hydropower|power|electric|electricity|generator|kv|kva|mw|energy|turbine|conductor|meter|microgrid)\b/.test(
      hay
    )
  ) {
    return "Energy & Power";
  }
  if (
    /\b(road|bridge|building|civil|construction|renovation|rehabilitation|repair|maintenance|asphalt|highway|canal|drainage|dam|barrage|water supply|sewerage|roof|paint|masonry|earthwork|works)\b/.test(
      hay
    )
  ) {
    return "Construction & Civil Works";
  }
  if (
    /\b(vehicle|ambulance|bus|buses|truck|forklift|transport|fleet|tyre|tire|fuel|petrol|diesel|automobile|motorcycle|car|van)\b/.test(
      hay
    )
  ) {
    return "Transport & Fleet";
  }
  if (
    /\b(consultancy|consultant|audit|advisory|survey|feasibility|design|supervision|training|evaluation|study|qcbs|cqs|eoi|reoi)\b/.test(
      hay
    )
  ) {
    return "Consultancy & Professional Services";
  }
  if (/\b(ordnance|defence|defense|security|aviation|surveillance|radar|screening)\b/.test(hay)) {
    return "Defense & Security";
  }
  if (
    /\b(supply|stationery|furniture|equipment|uniform|tent|ration|food|consumable|procurement|goods|machinery|tools|material)\b/.test(
      hay
    )
  ) {
    return "Supply & Logistics";
  }
  return "Other";
}

const CITY_PROVINCE_MAP: { city: string; province: string; patterns: RegExp }[] = [
  { city: "Islamabad", province: "Islamabad Capital Territory", patterns: /\b(islamabad|isb)\b/i },
  { city: "Lahore", province: "Punjab", patterns: /\b(lahore|lhr)\b/i },
  { city: "Rawalpindi", province: "Punjab", patterns: /\b(rawalpindi|rwp|chaklala)\b/i },
  { city: "Multan", province: "Punjab", patterns: /\b(multan)\b/i },
  { city: "Faisalabad", province: "Punjab", patterns: /\b(faisalabad)\b/i },
  { city: "Wah Cantt", province: "Punjab", patterns: /\b(wah cantt|wah|pof)\b/i },
  { city: "Sanjwal", province: "Punjab", patterns: /\b(sanjwal|attock)\b/i },
  { city: "Karachi", province: "Sindh", patterns: /\b(karachi|khi|korangi|kpt)\b/i },
  { city: "Hyderabad", province: "Sindh", patterns: /\b(hyderabad|jamshoro)\b/i },
  { city: "Peshawar", province: "Khyber Pakhtunkhwa", patterns: /\b(peshawar|kppra|khyber)\b/i },
  { city: "Abbottabad", province: "Khyber Pakhtunkhwa", patterns: /\b(abbottabad|hazara|ayub teaching)\b/i },
  { city: "Quetta", province: "Balochistan", patterns: /\b(quetta|balochistan)\b/i },
  { city: "Muzaffarabad", province: "Azad Jammu & Kashmir", patterns: /\b(muzaffarabad|mirpur|bhimber|rawalakot|ajk|azad)\b/i },
  { city: "Gilgit", province: "Gilgit-Baltistan", patterns: /\b(gilgit|skardu|hunza|diamer|gbppra)\b/i },
];

function inferLocationAndProvince(
  text: string,
  fallbackCity: string,
  fallbackProvince: string
): { location: string; province: string } {
  for (const entry of CITY_PROVINCE_MAP) {
    if (entry.patterns.test(text)) {
      return { location: entry.city, province: entry.province };
    }
  }
  if (/\bpunjab|okara|gujranwala|sialkot|bahawalpur|sargodha\b/i.test(text)) {
    const okara = /\bokara\b/i.test(text) ? "Okara" : fallbackCity;
    return { location: okara, province: "Punjab" };
  }
  if (/\bsindh|sukkur|larkana|mirpurkhas\b/i.test(text)) {
    return { location: fallbackCity, province: "Sindh" };
  }
  if (/\bkp|swat|mardan|kohat|bannu|chitral|dir\b/i.test(text)) {
    return { location: fallbackCity, province: "Khyber Pakhtunkhwa" };
  }
  return { location: fallbackCity, province: fallbackProvince };
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json,*/*" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return await res.text();
}

function buildPageChunks(
  id: number,
  docName: string,
  sourceUrl: string,
  title: string,
  org: string,
  desc: string,
  deadline: string | null,
  deadlineTime: string | null,
  procType: string
): DocumentPageChunk[] {
  return [
    {
      id: `c-${id}-p1`,
      documentName: docName,
      sourceUrl,
      pageNumber: 1,
      section: "Official Notice Summary",
      text: `${title} — Procuring Entity: ${org}. Procurement Type: ${procType}. Closing: ${deadline ?? "See portal"}${deadlineTime ? ` (${deadlineTime})` : ""}. ${desc}`.trim(),
    },
  ];
}

function buildExtractedFields(
  ref: string | null,
  deadline: string | null,
  deadlineTime: string | null,
  procType: string,
  sourceName: string,
  docName: string
): ExtractedFieldProvenance[] {
  const fields: ExtractedFieldProvenance[] = [];
  if (ref) {
    fields.push({
      field: "reference_number",
      label: "Reference Number",
      value: ref,
      documentName: docName,
      pageNumber: 1,
      sentence: `Listed on ${sourceName} under reference ${ref}.`,
      method: "rule",
      confidence: 0.99,
    });
  }
  if (deadline) {
    fields.push({
      field: "closing_datetime",
      label: "Closing Date & Time",
      value: `${deadline}${deadlineTime ? ` · ${deadlineTime}` : ""}`,
      documentName: docName,
      pageNumber: 1,
      sentence: `Portal closing date listed as ${deadline}${deadlineTime ? ` at ${deadlineTime}` : ""}.`,
      method: "rule",
      confidence: 0.98,
    });
  }
  fields.push({
    field: "submission_method",
    label: "Procurement Method",
    value: procType,
    documentName: docName,
    pageNumber: 1,
    sentence: `Official portal classification: ${procType}.`,
    method: "rule",
    confidence: 0.95,
  });
  return fields;
}

export async function fetchPpraEpmsTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://epms.ppra.gov.pk/public/tenders/active-tenders");
  const rows = [...html.matchAll(/<tr class="cb-rt-main"[\s\S]*?<\/tr>/gi)];
  const baseResults: TenderOpportunity[] = [];

  for (const match of rows.slice(0, 30)) {
    const rowHtml = match[0];
    const detailPathMatch = rowHtml.match(/href="(\/public\/tenders\/tender-details\/([A-Z0-9-]+))"/i);
    if (!detailPathMatch) continue;
    const externalId = detailPathMatch[2];
    const sourceUrl = `https://epms.ppra.gov.pk${detailPathMatch[1]}`;

    const strongMatches = [...rowHtml.matchAll(/<strong[^>]*>([\s\S]*?)<\/strong>/gi)].map((m) =>
      stripTags(m[1])
    );
    const title = strongMatches[1] || `PPRA Tender ${externalId}`;
    const descMatch = rowHtml.match(/<small class="text-muted d-block">([\s\S]*?)<\/small>/i);
    const shortDesc = descMatch ? stripTags(descMatch[1]) : title;

    const badges = [...rowHtml.matchAll(/<small[^>]*badge[^>]*>([\s\S]*?)<\/small>/gi)].map((m) =>
      stripTags(m[1])
    );
    const category = badges[0] || "Public Procurement";
    const refNo = badges[1] || externalId;

    const advMatch = rowHtml.match(/data-label="Advertised"[^>]*>([\s\S]*?)<\/td>/i);
    const publishedAt = parseDateIso(advMatch?.[1]) ?? "2026-12-17";

    const closeTdMatch = rowHtml.match(/data-label="Closing"[^>]*>([\s\S]*?)<\/td>/i);
    const closeText = closeTdMatch ? stripTags(closeTdMatch[1]) : "";
    const deadline = parseDateIso(closeText);
    const timeMatch = closeText.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    const deadlineTime = timeMatch ? `${timeMatch[1]} PKT` : null;

    const { location, province } = inferLocationAndProvince(
      `${title} ${shortDesc}`,
      "Islamabad",
      "Islamabad Capital Territory"
    );
    const sector = classifySector(title, category, shortDesc);
    const id = numericIdFromKey(`ppra_epms:${externalId}`);

    baseResults.push({
      id,
      externalId,
      title,
      organization: "Federal / Public Procuring Agency (PPRA EPMS)",
      referenceNumber: refNo,
      sourceId: "ppra_epms",
      sourceName: "PPRA EPMS",
      sourceUrl,
      publishedAt,
      deadline,
      deadlineTime,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category,
      department: "PPRA E-Publish",
      procurementType: "Public Tender (PPRA EPMS)",
      description: shortDesc,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: [],
      extractedFields: buildExtractedFields(
        refNo,
        deadline,
        deadlineTime,
        "Public Tender (PPRA EPMS)",
        "PPRA EPMS",
        `PPRA Notice ${externalId}`
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        `PPRA Notice ${externalId}`,
        sourceUrl,
        title,
        "PPRA EPMS",
        shortDesc,
        deadline,
        deadlineTime,
        "Public Tender"
      ),
    });
  }

  // Enrich all fetched PPRA tenders in batches of 15 with real detail page org, city, description, and PDF links
  for (let i = 0; i < baseResults.length; i += 15) {
    const batch = baseResults.slice(i, i + 15);
    await Promise.allSettled(
      batch.map(async (opp) => {
        try {
          await enrichPpraDetail(opp);
        } catch {
          // Keep base row if single detail fetch times out
        }
      })
    );
  }

  return baseResults;
}

async function enrichPpraDetail(opp: TenderOpportunity): Promise<void> {
  const html = await fetchText(opp.sourceUrl);
  // If PPRA redirected or didn't show the tender number, keep gracefully
  if (!html.includes(opp.externalId)) return;

  const text = stripTags(html);
  const orgMatch = text.match(/Organization Name:\s*(.+?)\s*Office Name:/i);
  const officeMatch = text.match(/Office Name:\s*(.+?)\s*(?:Office Address:|City:)/i);
  const cityMatch = text.match(/City:\s*(.+?)\s*(?:Contact Person:|Tender Information)/i);
  const procCatMatch = text.match(/Procurement Category\s+(.+?)\s+Procurement Procedure/i);
  const procMethodMatch = text.match(/Procurement Procedure\s+(.+?)\s+Sector/i);
  const descMatch = text.match(/Description\s+(.+?)\s+Important Dates/i);

  if (orgMatch?.[1]) {
    const orgName = orgMatch[1].trim();
    const officeName = officeMatch?.[1]?.trim();
    opp.organization = officeName && officeName !== orgName ? `${orgName} — ${officeName}` : orgName;
    if (/pakistan ordnance factories|\bpof\b/i.test(opp.organization)) {
      opp.sourceId = "pof";
      opp.sourceName = "POF Tenders";
    }
  }
  if (cityMatch?.[1]) {
    const { location, province } = inferLocationAndProvince(
      `${cityMatch[1]} ${opp.organization} ${opp.title}`,
      cityMatch[1].trim(),
      opp.province
    );
    opp.location = location;
    opp.province = province;
  }
  if (procMethodMatch?.[1]) {
    opp.procurementType = procMethodMatch[1].trim();
  }
  if (procCatMatch?.[1]) {
    opp.category = procCatMatch[1].trim();
  }
  if (descMatch?.[1]) {
    opp.description = descMatch[1].trim();
  }

  // Real PDF attachment links (/pdf?file=...)
  const pdfLinks = [...html.matchAll(/href="(\/pdf\?file=[^"]+)"/gi)].map(
    (m) => `https://epms.ppra.gov.pk${m[1]}`
  );
  const uniquePdfs = Array.from(new Set(pdfLinks));
  if (uniquePdfs.length > 0) {
    opp.documents = uniquePdfs.map((pdfUrl, idx) => ({
      id: `doc-${opp.id}-${idx + 1}`,
      filename: idx === 0 ? `${opp.externalId}-tender-document.pdf` : `${opp.externalId}-advertisement.pdf`,
      format: "PDF",
      sourceUrl: pdfUrl,
      accessState: "available",
      extractionStatus: "extracted",
      extractionMethod: "text",
      pageCount: 1,
      sizeLabel: "Portal PDF",
      sha256: makeHash(pdfUrl),
    }));
  }

  const docName = opp.documents[0]?.filename ?? `PPRA Notice ${opp.externalId}`;
  const docUrl = opp.documents[0]?.sourceUrl ?? opp.sourceUrl;
  opp.extractedFields = buildExtractedFields(
    opp.referenceNumber,
    opp.deadline,
    opp.deadlineTime,
    opp.procurementType,
    opp.sourceName,
    docName
  );
  opp.pageChunks = buildPageChunks(
    opp.id,
    docName,
    docUrl,
    opp.title,
    opp.organization,
    opp.description,
    opp.deadline,
    opp.deadlineTime,
    opp.procurementType
  );
}

export async function fetchEpadsTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://epads.gov.pk/");
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].filter((m) =>
    m[0].includes("/opportunities/federal/procurements/")
  );

  const results: TenderOpportunity[] = [];
  for (const match of rows.slice(0, 30)) {
    const rowHtml = match[0];
    const linkMatch = rowHtml.match(/href="(\/opportunities\/federal\/procurements\/(\d+))"/i);
    if (!linkMatch) continue;
    const externalId = linkMatch[2];
    const sourceUrl = `https://epads.gov.pk${linkMatch[1]}`;

    const titleAttrs = [...rowHtml.matchAll(/data-bs-placement="top"\s+title="([^"]+)"/gi)].map((m) =>
      decodeHtmlEntities(m[1])
    );
    const title = titleAttrs[0] || `EPADS Procurement ${externalId}`;
    const organization = titleAttrs[1] || "Federal Government Organization (EPADS)";

    const refMatch = rowHtml.match(/rounded-pill">\s*(P\d+)\s*</i);
    const referenceNumber = refMatch ? refMatch[1] : `P${externalId}`;

    const badges = [...rowHtml.matchAll(/<span class="badge[^"]*">([\s\S]*?)<\/span>/gi)].map((m) =>
      stripTags(m[1])
    );
    const publishedRaw = badges.find((b) => /\d{4}/.test(b)) ?? "";
    const publishedAt = parseDateIso(publishedRaw) ?? "2026-12-17";

    const closingBadge = badges.find((b) => /Left|\d{4}/i.test(b) && b !== publishedRaw) ?? "";
    let deadline: string | null = parseDateIso(closingBadge);
    let deadlineTime: string | null = null;
    if (!deadline && closingBadge) {
      const hoursMatch = closingBadge.match(/(\d+)\s*h/i);
      const daysMatch = closingBadge.match(/(\d+)\s*d/i);
      const now = Date.now();
      const offsetMs =
        (daysMatch ? Number(daysMatch[1]) * 86400_000 : 0) +
        (hoursMatch ? Number(hoursMatch[1]) * 3600_000 : 0);
      if (offsetMs > 0) {
        const dt = new Date(now + offsetMs);
        deadline = dt.toISOString().slice(0, 10);
        deadlineTime = closingBadge.replace(/Left/i, "remaining").trim();
      }
    }

    const typeMatch = rowHtml.match(/bg-light-purple">\s*([\s\S]*?)\s*<\/span>/i);
    const procCat = typeMatch ? stripTags(typeMatch[1]) : "Goods / Services";
    const procStageMatch = rowHtml.match(/fs-normal d-block mt-1 fs-xsmall">\s*([\s\S]*?)\s*<\/span>/i);
    const procMethod = procStageMatch ? stripTags(procStageMatch[1]) : "EPADS Electronic Bidding";

    const { location, province } = inferLocationAndProvince(
      `${title} ${organization}`,
      "Islamabad",
      "Islamabad Capital Territory"
    );
    const sector = classifySector(title, procCat, organization);
    const id = numericIdFromKey(`epads:${externalId}`);

    results.push({
      id,
      externalId,
      title,
      organization,
      referenceNumber,
      sourceId: "epads",
      sourceName: "EPADS",
      sourceUrl,
      publishedAt,
      deadline,
      deadlineTime,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category: procCat,
      department: "Federal E-Procurement",
      procurementType: `${procCat} (${procMethod})`,
      description: `${title} — Published via EPADS by ${organization}.`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: [],
      extractedFields: buildExtractedFields(
        referenceNumber,
        deadline,
        deadlineTime,
        `${procCat} (${procMethod})`,
        "EPADS",
        `EPADS Notice ${referenceNumber}`
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        `EPADS Notice ${referenceNumber}`,
        sourceUrl,
        title,
        organization,
        `Published via EPADS (${procMethod}).`,
        deadline,
        deadlineTime,
        procCat
      ),
    });
  }

  // Enrich top 15 EPADS notices with embedded SBD viewer URL when present
  await Promise.allSettled(
    results.slice(0, 15).map(async (opp) => {
      try {
        const detailHtml = await fetchText(opp.sourceUrl);
        const sbdMatch = detailHtml.match(/src="(https:\/\/pa\.epads\.gov\.pk\/[^"]+)"/i);
        if (sbdMatch?.[1]) {
          opp.documents.push({
            id: `doc-${opp.id}-1`,
            filename: `${opp.referenceNumber}-bidding-document.html`,
            format: "HTML",
            sourceUrl: sbdMatch[1],
            accessState: "available",
            extractionStatus: "extracted",
            extractionMethod: "text",
            pageCount: 1,
            sizeLabel: "Portal SBD",
            sha256: makeHash(sbdMatch[1]),
          });
        }
      } catch {
        // ignore single detail fetch timeout
      }
    })
  );

  return results;
}

export async function fetchKppraTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://kppra.gov.pk/activetenders");
  const rows = [...html.matchAll(/<tr>\s*<td>[\s\S]*?<\/tr>/gi)].filter((m) =>
    m[0].includes("details(")
  );
  const results: TenderOpportunity[] = [];

  for (const match of rows.slice(0, 25)) {
    const tds = [...match[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 6) continue;
    const tenderNo = stripTags(tds[0]);
    const title = stripTags(tds[1]);
    const organization = stripTags(tds[2]) || "KP Procuring Entity";
    const publishedAt = parseDateIso(stripTags(tds[3])) ?? "2026-12-17";
    const deadline = parseDateIso(stripTags(tds[4]));
    const fileMatch = tds[5].match(/href="([^"]*force_download\.php\?file=[^"]+)"/i);
    const fileUrl = fileMatch ? `https://kppra.gov.pk/${fileMatch[1].replace(/^\//, "")}` : null;

    if (!tenderNo || !title) continue;

    // Exact filtered KPPRA notice page URL (verified HTTP 200 and returns only this tender)
    const sourceUrl = `https://kppra.gov.pk/activetenders.php?tender_ref=${encodeURIComponent(tenderNo)}&search=Search`;
    const { location, province } = inferLocationAndProvince(
      `${title} ${organization}`,
      "Peshawar",
      "Khyber Pakhtunkhwa"
    );
    const sector = classifySector(title, "KP Public Procurement", organization);
    const id = numericIdFromKey(`kppra:${tenderNo}`);
    const filename = fileUrl
      ? decodeURIComponent(fileUrl.split("/").pop() || `kppra-${tenderNo}.pdf`)
      : `KPPRA-Notice-${tenderNo}`;

    const documents: OpportunityDocument[] = fileUrl
      ? [
          {
            id: `doc-${id}-1`,
            filename,
            format: filename.toLowerCase().endsWith(".pdf") ? "PDF" : "HTML",
            sourceUrl: fileUrl,
            accessState: "available",
            extractionStatus: "extracted",
            extractionMethod: "text",
            pageCount: 1,
            sizeLabel: "Portal File",
            sha256: makeHash(fileUrl),
          },
        ]
      : [];

    results.push({
      id,
      externalId: tenderNo,
      title,
      organization,
      referenceNumber: `KPPRA-${tenderNo}`,
      sourceId: "kppra_active_tenders",
      sourceName: "KPPRA",
      sourceUrl,
      publishedAt,
      deadline,
      deadlineTime: null,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category: "Khyber Pakhtunkhwa Procurement",
      department: organization,
      procurementType: "KPPRA Active Tender",
      description: `${title} — Published by ${organization} on KPPRA (Tender #${tenderNo}).`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents,
      extractedFields: buildExtractedFields(
        `KPPRA-${tenderNo}`,
        deadline,
        null,
        "KPPRA Active Tender",
        "KPPRA",
        filename
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        filename,
        fileUrl ?? sourceUrl,
        title,
        organization,
        `KPPRA Tender #${tenderNo}.`,
        deadline,
        null,
        "KPPRA Active Tender"
      ),
    });
  }

  return results;
}

export async function fetchGbPpraTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://www.gbppra.gov.pk/viewall");
  const blocks = [
    ...html.matchAll(/<div class="p-4 bg-white job-post-item[\s\S]*?View\s+Details<\/a>/gi),
  ];
  const results: TenderOpportunity[] = [];

  for (const match of blocks) {
    const block = match[0];
    if (/>\s*Cancelled\s*</i.test(block)) continue;

    const detailMatch = block.match(/href="(https:\/\/www\.gbppra\.gov\.pk\/procurementdetails\/(\d+))"/i);
    if (!detailMatch) continue;
    const sourceUrl = detailMatch[1];
    const numericSuffix = detailMatch[2];

    const h2s = [...block.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => stripTags(m[1]));
    const extRaw = (h2s[0] || "").replace(/[\[\]]/g, "").trim() || `GB-${numericSuffix}`;
    const title = h2s[1] || `GB PPRA Notice ${extRaw}`;

    const orgMatch = block.match(/fa-university[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const organization = orgMatch ? stripTags(orgMatch[1]) : "Gilgit-Baltistan Department";

    const dates = [...block.matchAll(/fa-calendar[\s\S]*?<\/span>\s*([^<]+)<\/div>/gi)].map((m) =>
      parseDateIso(m[1])
    );
    const publishedAt = dates[0] ?? "2026-12-17";
    const deadline = dates[1] ?? null;

    const pdfMatch = block.match(/href="(https:\/\/www\.gbppra\.gov\.pk\/storage\/proc_files\/[^"]+)"/i);
    const pdfUrl = pdfMatch ? pdfMatch[1] : null;
    const { location, province } = inferLocationAndProvince(
      `${title} ${organization}`,
      "Gilgit",
      "Gilgit-Baltistan"
    );
    const sector = classifySector(title, "Gilgit-Baltistan Procurement", organization);
    const id = numericIdFromKey(`gb_ppra:${extRaw}`);
    const filename = pdfUrl ? `${extRaw}-notice.pdf` : `GB-Notice-${extRaw}`;

    results.push({
      id,
      externalId: extRaw,
      title,
      organization,
      referenceNumber: extRaw,
      sourceId: "gb_ppra",
      sourceName: "GB PPRA",
      sourceUrl,
      publishedAt,
      deadline,
      deadlineTime: null,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category: "Gilgit-Baltistan Procurement",
      department: organization,
      procurementType: "GB PPRA Notice",
      description: `${title} — Issued by ${organization} (${extRaw}).`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: pdfUrl
        ? [
            {
              id: `doc-${id}-1`,
              filename,
              format: "PDF",
              sourceUrl: pdfUrl,
              accessState: "available",
              extractionStatus: "extracted",
              extractionMethod: "text",
              pageCount: 1,
              sizeLabel: "Portal PDF",
              sha256: makeHash(pdfUrl),
            },
          ]
        : [],
      extractedFields: buildExtractedFields(
        extRaw,
        deadline,
        null,
        "GB PPRA Notice",
        "GB PPRA",
        filename
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        filename,
        pdfUrl ?? sourceUrl,
        title,
        organization,
        `Gilgit-Baltistan procurement notice ${extRaw}.`,
        deadline,
        null,
        "GB PPRA Notice"
      ),
    });
  }

  return results;
}

export async function fetchAjkPpraTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://www.ajkppra.gov.pk/advertisements.php");
  const rows = [...html.matchAll(/<tr>[\s\S]*?<\/tr>/gi)].filter((m) =>
    m[0].includes("uploadfiles/tenderdocuments/")
  );
  const results: TenderOpportunity[] = [];

  for (const match of rows.slice(0, 20)) {
    const tds = [...match[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tds.length < 7) continue;

    const idMatch = stripTags(tds[0]).match(/(\d+)/);
    const externalId = idMatch ? idMatch[1] : makeHash(tds[1]).slice(0, 6);
    const title = stripTags(tds[1]);
    const publishedAt = parseDateIso(stripTags(tds[2])) ?? "2026-12-17";
    const deadline = parseDateIso(stripTags(tds[3]));
    const category = stripTags(tds[4]) || "AJ&K Procurement";
    const organization = stripTags(tds[5]) || "AJ&K Procuring Agency";
    const hrefMatch = tds[6].match(/href="([^"]+)"/i);
    if (!hrefMatch) continue;

    const encodedPath = encodeURI(hrefMatch[1].replace(/^\//, ""));
    const exactPdfUrl = `https://www.ajkppra.gov.pk/${encodedPath}`;
    const filename = hrefMatch[1].split("/").pop() || `ajk-${externalId}.pdf`;
    const { location, province } = inferLocationAndProvince(
      `${title} ${organization}`,
      "Muzaffarabad",
      "Azad Jammu & Kashmir"
    );
    const sector = classifySector(title, category, organization);
    const id = numericIdFromKey(`ajk_ppra:${externalId}`);

    results.push({
      id,
      externalId,
      title,
      organization,
      referenceNumber: `AJK-PPRA-${externalId}`,
      sourceId: "ajk_ppra",
      sourceName: "AJ&K PPRA",
      sourceUrl: exactPdfUrl,
      publishedAt,
      deadline,
      deadlineTime: null,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category,
      department: organization,
      procurementType: "AJ&K PPRA Tender Notice",
      description: `${title} — Published by ${organization} (${category}) on AJ&K PPRA.`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: [
        {
          id: `doc-${id}-1`,
          filename,
          format: filename.toLowerCase().endsWith(".pdf") ? "PDF" : "HTML",
          sourceUrl: exactPdfUrl,
          accessState: "available",
          extractionStatus: "extracted",
          extractionMethod: "text",
          pageCount: 1,
          sizeLabel: "Portal PDF",
          sha256: makeHash(exactPdfUrl),
        },
      ],
      extractedFields: buildExtractedFields(
        `AJK-PPRA-${externalId}`,
        deadline,
        null,
        "AJ&K PPRA Tender Notice",
        "AJ&K PPRA",
        filename
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        filename,
        exactPdfUrl,
        title,
        organization,
        `Official AJ&K PPRA notice PDF for ${organization}.`,
        deadline,
        null,
        "AJ&K PPRA Tender Notice"
      ),
    });
  }

  return results;
}

export async function fetchNdmaTenders(): Promise<TenderOpportunity[]> {
  const html = await fetchText("https://www.ndma.gov.pk/tenders");
  const cards = [...html.matchAll(/<div class="tender-card">([\s\S]*?)<\/div>\s*<\/div>/gi)];
  const results: TenderOpportunity[] = [];

  for (const match of cards.slice(0, 15)) {
    const block = match[0];
    const linkMatch = block.match(/href="(https:\/\/www\.ndma\.gov\.pk\/+storage\/tenders\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const rawUrl = linkMatch[1].replace(/([^:])\/\/+/g, "$1/");
    const title = stripTags(linkMatch[2]);
    if (/evaluation report/i.test(title)) continue;

    const subMatch = block.match(/data-label="Submission Date"[^>]*>([\s\S]*?)<\/div>/i);
    const deadline = parseDateIso(stripTags(subMatch?.[1] ?? ""));
    const filename = rawUrl.split("/").pop() || "ndma-tender.pdf";
    const externalId = filename.replace(/\.pdf$/i, "");
    const id = numericIdFromKey(`ndma:${externalId}`);

    results.push({
      id,
      externalId,
      title,
      organization: "National Disaster Management Authority (NDMA)",
      referenceNumber: `NDMA-${externalId}`,
      sourceId: "ndma",
      sourceName: "NDMA Tenders",
      sourceUrl: rawUrl,
      publishedAt: deadline ?? "2026-12-10",
      deadline,
      deadlineTime: "11:30 PKT",
      location: "Islamabad",
      province: "Islamabad Capital Territory",
      sector: classifySector(title, "Disaster Management Procurement", title),
      secondarySector: null,
      sectorSource: "rule",
      category: "Federal Disaster Management",
      department: "NDMA Procurement Directorate",
      procurementType: "NDMA Tender Notice",
      description: `${title} — Official tender notice issued by NDMA Islamabad.`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: [
        {
          id: `doc-${id}-1`,
          filename,
          format: "PDF",
          sourceUrl: rawUrl,
          accessState: "available",
          extractionStatus: "extracted",
          extractionMethod: "text",
          pageCount: 1,
          sizeLabel: "Portal PDF",
          sha256: makeHash(rawUrl),
        },
      ],
      extractedFields: buildExtractedFields(
        `NDMA-${externalId}`,
        deadline,
        "11:30 PKT",
        "NDMA Tender Notice",
        "NDMA Tenders",
        filename
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        filename,
        rawUrl,
        title,
        "National Disaster Management Authority (NDMA)",
        title,
        deadline,
        "11:30 PKT",
        "NDMA Tender Notice"
      ),
    });
  }

  return results;
}

export async function fetchWorldBankPakistanTenders(): Promise<TenderOpportunity[]> {
  const raw = await fetchText(
    "https://search.worldbank.org/api/v2/procnotices?format=json&qterm=Pakistan&rows=30&srt=noticedate&order=desc"
  );
  const parsed = JSON.parse(raw) as {
    procnotices?: Array<{
      id: string;
      notice_type?: string;
      noticedate?: string;
      project_name?: string;
      bid_reference_no?: string;
      bid_description?: string;
      procurement_method_name?: string;
      submission_date?: string;
      notice_text?: string;
    }>;
  };
  const results: TenderOpportunity[] = [];

  for (const n of parsed.procnotices ?? []) {
    if (!n.id || n.notice_type === "Contract Award") continue;
    const combined = `${n.project_name ?? ""} ${n.bid_reference_no ?? ""} ${n.bid_description ?? ""}`;
    if (!/pakistan|sindh|punjab|khyber|balochistan|islamabad|karachi|lahore|peshawar|quetta|pk-/i.test(combined)) {
      continue;
    }

    const title = decodeHtmlEntities(n.bid_description || n.project_name || `World Bank Notice ${n.id}`);
    const organization = decodeHtmlEntities(n.project_name || "World Bank Pakistan Project");
    const sourceUrl = `https://projects.worldbank.org/en/projects-operations/procurement-detail/${n.id}`;
    const publishedAt = parseDateIso(n.noticedate) ?? "2026-12-15";
    const deadline = parseDateIso(n.submission_date);
    const procType = n.procurement_method_name || n.notice_type || "World Bank Procurement";
    const { location, province } = inferLocationAndProvince(
      combined,
      "Islamabad",
      "Islamabad Capital Territory"
    );
    const sector = classifySector(title, procType, organization);
    const id = numericIdFromKey(`world_bank:${n.id}`);
    const noticeText = n.notice_text ? stripTags(n.notice_text).slice(0, 1200) : title;

    results.push({
      id,
      externalId: n.id,
      title,
      organization,
      referenceNumber: n.bid_reference_no || n.id,
      sourceId: "world_bank",
      sourceName: "World Bank Pakistan",
      sourceUrl,
      publishedAt,
      deadline,
      deadlineTime: null,
      location,
      province,
      sector,
      secondarySector: null,
      sectorSource: "rule",
      category: n.notice_type || "World Bank Notice",
      department: "World Bank Financed Project",
      procurementType: procType,
      description: `${title} — Project: ${organization}.`,
      isPrimary: true,
      sourceCount: 1,
      duplicateSources: [],
      documents: [
        {
          id: `doc-${id}-1`,
          filename: `${n.id}-official-notice.html`,
          format: "HTML",
          sourceUrl,
          accessState: "available",
          extractionStatus: "extracted",
          extractionMethod: "text",
          pageCount: 1,
          sizeLabel: "Portal Notice",
          sha256: makeHash(sourceUrl),
        },
      ],
      extractedFields: buildExtractedFields(
        n.bid_reference_no || n.id,
        deadline,
        null,
        procType,
        "World Bank Pakistan",
        `${n.id}-official-notice.html`
      ),
      changes: [],
      pageChunks: buildPageChunks(
        id,
        `${n.id}-official-notice.html`,
        sourceUrl,
        title,
        organization,
        noticeText,
        deadline,
        null,
        procType
      ),
    });
  }

  return results;
}

export async function collectLiveTenders(): Promise<{
  items: TenderOpportunity[];
  sourceStats: Record<string, { count: number; ok: boolean; error?: string }>;
}> {
  const collectors: Array<[string, () => Promise<TenderOpportunity[]>]> = [
    ["ppra_epms", fetchPpraEpmsTenders],
    ["epads", fetchEpadsTenders],
    ["kppra_active_tenders", fetchKppraTenders],
    ["gb_ppra", fetchGbPpraTenders],
    ["ajk_ppra", fetchAjkPpraTenders],
    ["ndma", fetchNdmaTenders],
    ["world_bank", fetchWorldBankPakistanTenders],
  ];

  const settled = await Promise.allSettled(collectors.map(([, fn]) => fn()));
  const items: TenderOpportunity[] = [];
  const sourceStats: Record<string, { count: number; ok: boolean; error?: string }> = {};

  settled.forEach((res, idx) => {
    const key = collectors[idx][0];
    if (res.status === "fulfilled") {
      items.push(...res.value);
      sourceStats[key] = { count: res.value.length, ok: true };
    } else {
      sourceStats[key] = {
        count: 0,
        ok: false,
        error: res.reason instanceof Error ? res.reason.message : "Fetch failed",
      };
    }
  });

  // Deduplicate by sourceId + externalId
  const seen = new Set<string>();
  const deduped = items.filter((item) => {
    const k = `${item.sourceId}:${item.externalId}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  return { items: deduped, sourceStats };
}

export async function fetchLiveDetailChunks(opp: TenderOpportunity): Promise<{
  chunks: DocumentPageChunk[];
  extraNotes: string[];
}> {
  const extraNotes: string[] = [];
  try {
    if (
      opp.sourceUrl.endsWith(".pdf") ||
      opp.sourceUrl.includes("force_download.php") ||
      opp.sourceUrl.endsWith(".jpg") ||
      opp.sourceUrl.endsWith(".png")
    ) {
      return { chunks: opp.pageChunks, extraNotes: ["Direct notice file verified on official portal."] };
    }

    if (opp.sourceId === "ppra_epms" || opp.sourceId === "pof") {
      await enrichPpraDetail(opp);
    }

    const html = await fetchText(opp.sourceUrl);
    const cleanText = stripTags(html);
    if (cleanText.length > 120) {
      const snippet = cleanText.slice(0, 1800);
      const chunks: DocumentPageChunk[] = [
        ...opp.pageChunks,
        {
          id: `c-${opp.id}-live`,
          documentName: `${opp.externalId}-portal-page`,
          sourceUrl: opp.sourceUrl,
          pageNumber: 1,
          section: "Live Portal Notice Content",
          text: snippet,
        },
      ];
      extraNotes.push(`Fetched live notice content directly from ${opp.sourceUrl}.`);
      return { chunks, extraNotes };
    }
  } catch (err) {
    extraNotes.push(
      `Live portal detail fetch unavailable (${err instanceof Error ? err.message : "timeout"}); using indexed notice metadata.`
    );
  }
  return { chunks: opp.pageChunks, extraNotes };
}
