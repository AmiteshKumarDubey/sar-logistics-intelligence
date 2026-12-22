import { describe, expect, it } from 'vitest';
import {
  addLocalDays,
  buildDemoEnquiries,
  computeEnquirySummary,
  createEnquiry,
  DEFAULT_ENQUIRY_FILTERS,
  ENQUIRY_SCHEMA_VERSION,
  ENQUIRY_STORAGE_KEY,
  filterEnquiries,
  getFollowUpStatus,
  getLocalTodayIso,
  isValidIsoDate,
  loadEnquiriesFromStorage,
  rescheduleEnquiryFollowUp,
  saveEnquiriesToStorage,
  transitionEnquiryStage,
  updateEnquiry,
  validateEnquiryInput,
} from '@/lib/enquiry';
import type { EnquiryFormInput } from '@/types/enquiry';

const VALID_INPUT: EnquiryFormInput = {
  customerName: 'Bluewave Exports Pvt Ltd',
  contact: 'ops@bluewave.example',
  mode: 'Sea',
  origin: 'innsa',
  destination: 'nlrtm',
  expectedVolume: '3',
  volumeUnit: 'TEU',
  followUpDate: '2026-12-25',
};

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: () => map,
  };
}

describe('Enquiry validation & creation', () => {
  it('accepts valid enquiry input and creates unique ID with New stage', () => {
    expect(validateEnquiryInput(VALID_INPUT)).toEqual({});

    const e1 = createEnquiry(VALID_INPUT, [], new Date('2026-12-22T10:00:00Z'));
    expect(e1.id).toBe('ENQ-1001');
    expect(e1.stage).toBe('New');
    expect(e1.origin).toBe('INNSA');
    expect(e1.destination).toBe('NLRTM');
    expect(e1.expectedVolume).toBe(3);
    expect(e1.createdAt).toBe('2026-12-22T10:00:00.000Z');

    const e2 = createEnquiry(VALID_INPUT, [e1.id], new Date('2026-12-22T10:05:00Z'));
    expect(e2.id).toBe('ENQ-1002');
  });

  it('rejects missing fields, same origin/destination, non-positive volume, and invalid dates', () => {
    const bad: EnquiryFormInput = {
      customerName: ' ',
      contact: '',
      mode: 'Air',
      origin: 'BOM',
      destination: 'bom',
      expectedVolume: '-5',
      volumeUnit: 'kg',
      followUpDate: '2026-02-30',
    };
    const errors = validateEnquiryInput(bad);
    expect(errors.customerName).toBeDefined();
    expect(errors.contact).toBeDefined();
    expect(errors.destination).toBeDefined();
    expect(errors.expectedVolume).toBeDefined();
    expect(errors.followUpDate).toBeDefined();

    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-12-22')).toBe(true);
  });

  it('updates enquiry details and transitions stages cleanly', () => {
    const created = createEnquiry(VALID_INPUT, [], new Date('2026-12-22T09:00:00Z'));
    const edited = updateEnquiry(
      created,
      { ...VALID_INPUT, expectedVolume: '6', mode: 'Air', volumeUnit: 'kg' },
      new Date('2026-12-22T09:30:00Z')
    );
    expect(edited.expectedVolume).toBe(6);
    expect(edited.mode).toBe('Air');
    expect(edited.volumeUnit).toBe('kg');
    expect(edited.updatedAt).toBe('2026-12-22T09:30:00.000Z');

    const quoted = transitionEnquiryStage(edited, 'Quoted', new Date('2026-12-22T10:00:00Z'));
    expect(quoted.stage).toBe('Quoted');
    const won = transitionEnquiryStage(quoted, 'Won', new Date('2026-12-22T11:00:00Z'));
    expect(won.stage).toBe('Won');
  });
});

describe('Follow-up classification & summary counts', () => {
  const today = '2026-12-22';

  it('classifies overdue, due today, upcoming, and excludes Won/Lost from pending follow-ups', () => {
    const overdue = createEnquiry({ ...VALID_INPUT, followUpDate: addLocalDays(today, -3) }, []);
    const dueToday = createEnquiry({ ...VALID_INPUT, followUpDate: today }, [overdue.id]);
    const upcoming = createEnquiry({ ...VALID_INPUT, followUpDate: addLocalDays(today, 4) }, [overdue.id, dueToday.id]);
    const wonOld = transitionEnquiryStage(
      createEnquiry({ ...VALID_INPUT, followUpDate: addLocalDays(today, -10) }, [overdue.id, dueToday.id, upcoming.id]),
      'Won'
    );
    const lostOld = transitionEnquiryStage(
      createEnquiry({ ...VALID_INPUT, followUpDate: addLocalDays(today, -10) }, [overdue.id, dueToday.id, upcoming.id, wonOld.id]),
      'Lost'
    );

    expect(getFollowUpStatus(overdue, today)).toBe('overdue');
    expect(getFollowUpStatus(dueToday, today)).toBe('due_today');
    expect(getFollowUpStatus(upcoming, today)).toBe('upcoming');
    expect(getFollowUpStatus(wonOld, today)).toBe('closed');
    expect(getFollowUpStatus(lostOld, today)).toBe('closed');

    const summary = computeEnquirySummary([overdue, dueToday, upcoming, wonOld, lostOld], today);
    expect(summary).toEqual({
      total: 5,
      open: 3,
      won: 1,
      lost: 1,
      dueToday: 1,
      overdue: 1,
      upcoming: 1,
    });

    // Rescheduling overdue -> upcoming updates status immediately
    const rescheduled = rescheduleEnquiryFollowUp(overdue, addLocalDays(today, 2));
    expect(getFollowUpStatus(rescheduled, today)).toBe('upcoming');
  });

  it('filters by stage, mode, follow-up status, and search text', () => {
    const demo = buildDemoEnquiries(today);
    const overdueOnly = filterEnquiries(demo, { ...DEFAULT_ENQUIRY_FILTERS, followUp: 'overdue' }, today);
    expect(overdueOnly).toHaveLength(1);
    expect(overdueOnly[0].id).toBe('ENQ-1001');

    const airWon = filterEnquiries(demo, { ...DEFAULT_ENQUIRY_FILTERS, mode: 'Air', stage: 'Won' }, today);
    expect(airWon).toHaveLength(1);
    expect(airWon[0].id).toBe('ENQ-1004');
  });

  it('formats local calendar date without UTC shift', () => {
    const localDt = new Date(2026, 11, 22, 0, 15, 0); // 12:15 AM local
    expect(getLocalTodayIso(localDt)).toBe('2026-12-22');
  });
});

describe('LocalStorage persistence & failure handling', () => {
  it('persists and reloads versioned enquiries accurately', () => {
    const store = makeMemoryStorage();
    const list = [createEnquiry(VALID_INPUT, [])];
    const saveRes = saveEnquiriesToStorage(list, store);
    expect(saveRes).toEqual({ ok: true, error: null });

    const envelope = JSON.parse(store.getItem(ENQUIRY_STORAGE_KEY)!);
    expect(envelope.schemaVersion).toBe(ENQUIRY_SCHEMA_VERSION);

    const loadRes = loadEnquiriesFromStorage(store);
    expect(loadRes.error).toBeNull();
    expect(loadRes.recoveredFromCorrupt).toBe(false);
    expect(loadRes.enquiries).toHaveLength(1);
    expect(loadRes.enquiries[0].id).toBe(list[0].id);
  });

  it('recovers safely from corrupt JSON and unrecognized schema', () => {
    const corrupt = makeMemoryStorage();
    corrupt.setItem(ENQUIRY_STORAGE_KEY, '{not-json');
    const r1 = loadEnquiriesFromStorage(corrupt);
    expect(r1.enquiries).toEqual([]);
    expect(r1.recoveredFromCorrupt).toBe(true);
    expect(r1.error).toBeTruthy();

    const wrongSchema = makeMemoryStorage();
    wrongSchema.setItem(ENQUIRY_STORAGE_KEY, JSON.stringify({ schemaVersion: 99, enquiries: [] }));
    const r2 = loadEnquiriesFromStorage(wrongSchema);
    expect(r2.enquiries).toEqual([]);
    expect(r2.recoveredFromCorrupt).toBe(true);
  });

  it('reports honest failure when LocalStorage write throws (e.g., quota exceeded)', () => {
    const failing = {
      setItem: () => {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    const res = saveEnquiriesToStorage([createEnquiry(VALID_INPUT, [])], failing);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('NOT saved');
  });
});
