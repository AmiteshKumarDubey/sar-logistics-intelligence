import type {
  Enquiry,
  EnquiryFilters,
  EnquiryFormInput,
  EnquiryMode,
  EnquiryStage,
  EnquiryStorageEnvelope,
  EnquirySummary,
  EnquiryValidationErrors,
  FollowUpStatus,
  StorageLoadResult,
  StorageSaveResult,
  VolumeUnit,
} from '@/types/enquiry';

export const ENQUIRY_STORAGE_KEY = 'sar_logistics_enquiries_v1';
export const ENQUIRY_SCHEMA_VERSION = 1;

export const ENQUIRY_STAGES: EnquiryStage[] = ['New', 'Quoted', 'Won', 'Lost'];
export const ENQUIRY_MODES: EnquiryMode[] = ['Air', 'Sea'];
export const VOLUME_UNITS: VolumeUnit[] = ['kg', 'CBM', 'TEU', 'ton'];

export const DEFAULT_ENQUIRY_FILTERS: EnquiryFilters = {
  search: '',
  stage: 'ALL',
  mode: 'ALL',
  followUp: 'ALL',
};

/** Return today's date in the user's local calendar as YYYY-MM-DD (never UTC shift). */
export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Add calendar days to a YYYY-MM-DD string safely. */
export function addLocalDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return getLocalTodayIso(dt);
}

/** Strictly verify YYYY-MM-DD format and real calendar validity (rejects 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

export function isOpenStage(stage: EnquiryStage): boolean {
  return stage === 'New' || stage === 'Quoted';
}

/** Classify an enquiry's follow-up status relative to the user's local todayIso. */
export function getFollowUpStatus(
  enquiry: Pick<Enquiry, 'stage' | 'followUpDate'>,
  todayIso: string
): FollowUpStatus {
  if (!isOpenStage(enquiry.stage)) {
    return 'closed';
  }
  if (enquiry.followUpDate < todayIso) return 'overdue';
  if (enquiry.followUpDate === todayIso) return 'due_today';
  return 'upcoming';
}

/** Validate all required fields, positive volume, and calendar-valid follow-up date. */
export function validateEnquiryInput(input: EnquiryFormInput): EnquiryValidationErrors {
  const errors: EnquiryValidationErrors = {};

  if (!input.customerName.trim()) {
    errors.customerName = 'Customer name is required.';
  } else if (input.customerName.trim().length < 2) {
    errors.customerName = 'Enter at least 2 characters for customer name.';
  }

  if (!input.contact.trim()) {
    errors.contact = 'Contact email, phone, or person is required.';
  }

  if (!ENQUIRY_MODES.includes(input.mode)) {
    errors.mode = 'Select Air or Sea.';
  }

  if (!input.origin.trim()) {
    errors.origin = 'Origin port/city code is required.';
  }

  if (!input.destination.trim()) {
    errors.destination = 'Destination port/city code is required.';
  } else if (
    input.origin.trim() &&
    input.origin.trim().toLowerCase() === input.destination.trim().toLowerCase()
  ) {
    errors.destination = 'Destination must differ from origin.';
  }

  const volRaw = input.expectedVolume.trim();
  const volNum = Number(volRaw);
  if (!volRaw) {
    errors.expectedVolume = 'Expected volume is required.';
  } else if (!Number.isFinite(volNum) || volNum <= 0) {
    errors.expectedVolume = 'Expected volume must be a positive number.';
  }

  if (!VOLUME_UNITS.includes(input.volumeUnit)) {
    errors.volumeUnit = 'Select a valid volume unit.';
  }

  if (!input.followUpDate.trim()) {
    errors.followUpDate = 'Follow-up date is required.';
  } else if (!isValidIsoDate(input.followUpDate)) {
    errors.followUpDate = 'Enter a valid calendar date (YYYY-MM-DD).';
  }

  return errors;
}

/** Generate a unique, readable enquiry ID (e.g., ENQ-1001). */
export function generateEnquiryId(existingIds: Iterable<string>): string {
  const used = new Set(existingIds);
  let maxNum = 1000;
  for (const id of used) {
    const match = /^ENQ-(\d+)$/.exec(id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidate = `ENQ-${maxNum + 1}`;
  while (used.has(candidate)) {
    maxNum += 1;
    candidate = `ENQ-${maxNum + 1}`;
  }
  return candidate;
}

export function createEnquiry(
  input: EnquiryFormInput,
  existingIds: Iterable<string>,
  now: Date = new Date()
): Enquiry {
  const errors = validateEnquiryInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error('Cannot create enquiry with invalid fields.');
  }
  const timestamp = now.toISOString();
  return {
    id: generateEnquiryId(existingIds),
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    mode: input.mode,
    origin: input.origin.trim().toUpperCase(),
    destination: input.destination.trim().toUpperCase(),
    expectedVolume: Number(input.expectedVolume.trim()),
    volumeUnit: input.volumeUnit,
    followUpDate: input.followUpDate.trim(),
    stage: 'New',
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function updateEnquiry(
  existing: Enquiry,
  input: EnquiryFormInput,
  now: Date = new Date()
): Enquiry {
  const errors = validateEnquiryInput(input);
  if (Object.keys(errors).length > 0) {
    throw new Error('Cannot update enquiry with invalid fields.');
  }
  return {
    ...existing,
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    mode: input.mode,
    origin: input.origin.trim().toUpperCase(),
    destination: input.destination.trim().toUpperCase(),
    expectedVolume: Number(input.expectedVolume.trim()),
    volumeUnit: input.volumeUnit,
    followUpDate: input.followUpDate.trim(),
    updatedAt: now.toISOString(),
  };
}

export function transitionEnquiryStage(
  existing: Enquiry,
  nextStage: EnquiryStage,
  now: Date = new Date()
): Enquiry {
  if (existing.stage === nextStage) return existing;
  return {
    ...existing,
    stage: nextStage,
    updatedAt: now.toISOString(),
  };
}

export function rescheduleEnquiryFollowUp(
  existing: Enquiry,
  nextDate: string,
  now: Date = new Date()
): Enquiry {
  if (!isValidIsoDate(nextDate)) {
    throw new Error('Invalid follow-up date.');
  }
  return {
    ...existing,
    followUpDate: nextDate.trim(),
    updatedAt: now.toISOString(),
  };
}

export function computeEnquirySummary(
  enquiries: Enquiry[],
  todayIso: string
): EnquirySummary {
  let open = 0;
  let won = 0;
  let lost = 0;
  let dueToday = 0;
  let overdue = 0;
  let upcoming = 0;

  for (const e of enquiries) {
    if (e.stage === 'Won') {
      won += 1;
      continue;
    }
    if (e.stage === 'Lost') {
      lost += 1;
      continue;
    }
    open += 1;
    const status = getFollowUpStatus(e, todayIso);
    if (status === 'overdue') overdue += 1;
    else if (status === 'due_today') dueToday += 1;
    else if (status === 'upcoming') upcoming += 1;
  }

  return {
    total: enquiries.length,
    open,
    won,
    lost,
    dueToday,
    overdue,
    upcoming,
  };
}

export function filterEnquiries(
  enquiries: Enquiry[],
  filters: EnquiryFilters,
  todayIso: string
): Enquiry[] {
  const q = filters.search.trim().toLowerCase();
  return enquiries.filter((e) => {
    if (filters.stage !== 'ALL' && e.stage !== filters.stage) return false;
    if (filters.mode !== 'ALL' && e.mode !== filters.mode) return false;
    if (filters.followUp !== 'ALL') {
      if (getFollowUpStatus(e, todayIso) !== filters.followUp) return false;
    }
    if (q) {
      const hay = [
        e.id,
        e.customerName,
        e.contact,
        e.origin,
        e.destination,
        e.mode,
        e.stage,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function isValidStoredEnquiry(value: unknown): value is Enquiry {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    o.id.trim().length > 0 &&
    typeof o.customerName === 'string' &&
    o.customerName.trim().length > 0 &&
    typeof o.contact === 'string' &&
    ENQUIRY_MODES.includes(o.mode as EnquiryMode) &&
    typeof o.origin === 'string' &&
    typeof o.destination === 'string' &&
    typeof o.expectedVolume === 'number' &&
    Number.isFinite(o.expectedVolume) &&
    o.expectedVolume > 0 &&
    VOLUME_UNITS.includes(o.volumeUnit as VolumeUnit) &&
    typeof o.followUpDate === 'string' &&
    isValidIsoDate(o.followUpDate) &&
    ENQUIRY_STAGES.includes(o.stage as EnquiryStage) &&
    typeof o.createdAt === 'string' &&
    typeof o.updatedAt === 'string'
  );
}

/** Load enquiries safely from a Storage-compatible object (defaults to window.localStorage). */
export function loadEnquiriesFromStorage(
  storage?: Pick<Storage, 'getItem'> | null
): StorageLoadResult {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!target) {
    return {
      enquiries: [],
      error: 'Browser local storage is unavailable. Changes will not persist between visits.',
      recoveredFromCorrupt: false,
    };
  }

  let raw: string | null;
  try {
    raw = target.getItem(ENQUIRY_STORAGE_KEY);
  } catch {
    return {
      enquiries: [],
      error: 'Unable to read from browser local storage. Changes may not persist.',
      recoveredFromCorrupt: false,
    };
  }

  if (!raw) {
    return { enquiries: [], error: null, recoveredFromCorrupt: false };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as Record<string, unknown>).schemaVersion !== ENQUIRY_SCHEMA_VERSION ||
      !Array.isArray((parsed as Record<string, unknown>).enquiries)
    ) {
      return {
        enquiries: [],
        error: 'Stored enquiry data had an unrecognized format and was reset safely in memory.',
        recoveredFromCorrupt: true,
      };
    }

    const items = (parsed as EnquiryStorageEnvelope).enquiries;
    const valid = items.filter(isValidStoredEnquiry);
    if (valid.length !== items.length) {
      return {
        enquiries: valid,
        error: `${items.length - valid.length} invalid stored enquiry record(s) were skipped safely.`,
        recoveredFromCorrupt: true,
      };
    }

    return { enquiries: valid, error: null, recoveredFromCorrupt: false };
  } catch {
    return {
      enquiries: [],
      error: 'Stored enquiry data could not be parsed (corrupt JSON). Started with a clean list.',
      recoveredFromCorrupt: true,
    };
  }
}

/** Persist enquiries with schema version; never falsely reports success on quota/security error. */
export function saveEnquiriesToStorage(
  enquiries: Enquiry[],
  storage?: Pick<Storage, 'setItem'> | null,
  now: Date = new Date()
): StorageSaveResult {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!target) {
    return {
      ok: false,
      error: 'Local storage is unavailable — your change was kept in memory only and will NOT persist.',
    };
  }

  const envelope: EnquiryStorageEnvelope = {
    schemaVersion: ENQUIRY_SCHEMA_VERSION,
    savedAt: now.toISOString(),
    enquiries,
  };

  try {
    target.setItem(ENQUIRY_STORAGE_KEY, JSON.stringify(envelope));
    return { ok: true, error: null };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'QuotaExceededError'
        ? 'Local storage quota exceeded — change was NOT saved to browser storage.'
        : 'Failed to save to local storage — change was NOT persisted.';
    return { ok: false, error: message };
  }
}

/**
 * Optional, clearly labeled demonstration dataset — loaded ONLY when the user
 * explicitly clicks "Load Demo Data". Never auto-populated on first visit.
 */
export function buildDemoEnquiries(todayIso: string): Enquiry[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'ENQ-1001',
      customerName: 'Demo — Apex Precision Exports',
      contact: 'demo.buyer@example.com · +91 98000 00001',
      mode: 'Sea',
      origin: 'INNSA',
      destination: 'DEHAM',
      expectedVolume: 4,
      volumeUnit: 'TEU',
      followUpDate: addLocalDays(todayIso, -2),
      stage: 'Quoted',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: true,
    },
    {
      id: 'ENQ-1002',
      customerName: 'Demo — Horizon Pharma Imports',
      contact: 'logistics@example.com · +91 98000 00002',
      mode: 'Air',
      origin: 'FRA',
      destination: 'BOM',
      expectedVolume: 650,
      volumeUnit: 'kg',
      followUpDate: todayIso,
      stage: 'New',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: true,
    },
    {
      id: 'ENQ-1003',
      customerName: 'Demo — Coastal Agro Traders',
      contact: 'trade.desk@example.com · +91 98000 00003',
      mode: 'Sea',
      origin: 'INMUN',
      destination: 'AEJEA',
      expectedVolume: 28,
      volumeUnit: 'CBM',
      followUpDate: addLocalDays(todayIso, 3),
      stage: 'New',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: true,
    },
    {
      id: 'ENQ-1004',
      customerName: 'Demo — Meridian Auto Components',
      contact: 'procurement@example.com · +91 98000 00004',
      mode: 'Air',
      origin: 'MAA',
      destination: 'SIN',
      expectedVolume: 1200,
      volumeUnit: 'kg',
      followUpDate: addLocalDays(todayIso, -5),
      stage: 'Won',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemo: true,
    },
  ];
}
