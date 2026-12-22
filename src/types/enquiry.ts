export type EnquiryStage = 'New' | 'Quoted' | 'Won' | 'Lost';
export type EnquiryMode = 'Air' | 'Sea';
export type VolumeUnit = 'kg' | 'CBM' | 'TEU' | 'ton';
export type FollowUpStatus = 'overdue' | 'due_today' | 'upcoming' | 'closed';

export interface Enquiry {
  id: string;
  customerName: string;
  contact: string;
  mode: EnquiryMode;
  origin: string;
  destination: string;
  expectedVolume: number;
  volumeUnit: VolumeUnit;
  followUpDate: string; // YYYY-MM-DD (local calendar date)
  stage: EnquiryStage;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  isDemo?: boolean;
}

export interface EnquiryFormInput {
  customerName: string;
  contact: string;
  mode: EnquiryMode;
  origin: string;
  destination: string;
  expectedVolume: string; // kept as string in form for clean input validation
  volumeUnit: VolumeUnit;
  followUpDate: string;
}

export type EnquiryValidationErrors = Partial<
  Record<keyof EnquiryFormInput, string>
>;

export interface EnquiryFilters {
  search: string;
  stage: 'ALL' | EnquiryStage;
  mode: 'ALL' | EnquiryMode;
  followUp: 'ALL' | Exclude<FollowUpStatus, 'closed'> | 'closed';
}

export interface EnquirySummary {
  total: number;
  open: number;
  won: number;
  lost: number;
  dueToday: number;
  overdue: number;
  upcoming: number;
}

export interface EnquiryStorageEnvelope {
  schemaVersion: 1;
  savedAt: string;
  enquiries: Enquiry[];
}

export interface StorageLoadResult {
  enquiries: Enquiry[];
  error: string | null;
  recoveredFromCorrupt: boolean;
}

export interface StorageSaveResult {
  ok: boolean;
  error: string | null;
}
