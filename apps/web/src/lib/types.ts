export type Role = 'ADMIN' | 'OPERATOR';
export type Category = 'GURU' | 'MURID' | 'UMUM';
export type SignerType = 'KEPSEK' | 'PEMOHON' | 'WALI';
export type PersonMode = 'NONE' | 'SINGLE' | 'MULTIPLE';
export type LetterStatus = 'RENDERING' | 'GENERATED' | 'FAILED' | 'CANCELLED';
export type FieldType = 'text' | 'textarea' | 'date' | 'select';

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
  mustChangePassword: boolean;
}

export interface LetterField {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  default?: string;
  maxLength?: number;
  options?: string[];
  rows?: number;
  placeholder?: string;
}

export interface LetterTemplate {
  identityFields?: Array<{ name: string; label: string; maxLength: number; required: boolean }>;
  id: string;
  key: string;
  label: string;
  description: string;
  category: Category;
  signer: SignerType;
  personMode: PersonMode;
  maxPeople: number | null;
  icon: string | null;
  badge: string | null;
  defaultCode?: string;
  isBuiltin: boolean;
  active: boolean;
  version: number | null;
  versionId: string | null;
  versionCreatedAt: string | null;
  fields: LetterField[];
  sourceFilename: string | null;
}

export interface LetterTypesResponse {
  items: LetterTemplate[];
  publicGenerationEnabled: boolean;
}

export interface PersonSearchResult {
  id: string;
  name: string;
  identifier: string;
  detail: string;
}

export interface LetterPayload {
  revisionOfId?: string;
  manualPeople?: Record<string, string>[];
  templateKey: string;
  tanggalSurat: string;
  kodeArsip?: string;
  nomorSuratCustom?: string;
  requestId?: string;
  personId?: string;
  personIds?: string[];
  fields: Record<string, string>;
  output?: 'docx' | 'pdf';
}

export interface PreviewRecipient {
  position: number;
  name: string;
  identifier: string;
  kind: 'EMPLOYEE' | 'STUDENT';
}

export type DocumentBlock =
  | {
      kind: 'paragraph';
      text: string;
      align: 'left' | 'right' | 'center' | 'justify';
      bold: boolean;
    }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'image'; src: string };

export interface LetterPreview {
  pdfBase64?: string;
  previewHash?: string;
  document?: DocumentBlock[];
  templateKey: string;
  templateLabel: string;
  category: Category;
  letterDate: string;
  letterDateDisplay: string;
  archiveCode?: string;
  archiveCodeLabel?: string;
  number: string;
  fields: Array<{ name: string; label: string; value: string }>;
  recipients: PreviewRecipient[];
  signer: { name: string; nip: string; role: string; jabatan: string };
}

export interface GeneratedLetter {
  receipt: string;
  blob: Blob;
  filename: string;
  letterNumber: string;
  letterId: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  perPage: number;
  total: number;
  pages: number;
}

export interface LetterHistoryItem {
  id: string;
  letterNumber: string | null;
  letterTypeKey: string;
  letterTypeLabel: string;
  category: Category;
  status: LetterStatus;
  applicantName: string;
  applicantIdentifier: string | null;
  purpose: string | null;
  actorName: string;
  actorRole: string;
  createdAt: string;
  createdAtDisplay: string;
  letterDate: string;
  recipients: string[];
  formats: Array<'DOCX' | 'PDF'>;
}

export interface LetterDetail {
  revisionOf?: { id: string; letterNumber: string | null } | null;
  latestRevision?: { id: string; letterNumber: string | null } | null;
  id: string;
  letterNumber: string | null;
  requestId: string;
  letterTypeKey: string;
  letterTypeLabel: string;
  category: Category;
  status: LetterStatus;
  archiveCode: string;
  letterDate: string;
  letterDateDisplay: string;
  applicantName: string;
  applicantIdentifier: string | null;
  purpose: string | null;
  actorName: string;
  actorRole: string;
  createdAt: string;
  createdAtDisplay: string;
  updatedAt: string;
  generatedAt: string | null;
  error: string | null;
  template: Record<string, unknown> | null;
  templateVersion: number | null;
  payload: Record<string, unknown> | null;
  recipients: Array<{
    position: number;
    name: string;
    identifier: string;
    kind: string;
    snapshot: Record<string, unknown> | null;
  }>;
  files: Array<{
    format: 'DOCX' | 'PDF';
    filename: string;
    size: number;
    sha256: string;
    createdAt: string;
  }>;
  cancellation: {
    cancelledAt: string;
    cancelledAtDisplay: string;
    cancelledBy: string | null;
    reason: string | null;
  } | null;
}

export interface DashboardOverview {
  metrics: {
    activityThisMonth: number;
    previousMonthTotal: number;
    monthDeltaPercent: number | null;
    totalLetters: number;
    generatedThisMonth: number;
    cancelledThisMonth: number;
    needsAttention: number;
    statusCounts: Record<LetterStatus, number>;
  };
  trend: Array<{ date: string; total: number; generated: number }>;
  byType: Array<{ key: string; label: string; total: number }>;
  recent: Array<{
    id: string;
    letterNumber: string | null;
    applicantName: string;
    letterTypeLabel: string;
    status: LetterStatus;
    createdAtDisplay: string;
  }>;
  master: { employees: number; students: number; archiveCodes: number };
  archive: { files: number; bytes: number };
  templateVersions: number;
}

export interface Employee {
  id: string;
  nip: string;
  nama: string;
  jabatan: string;
  golongan: string | null;
  ttl: string | null;
  statusPegawai: string | null;
  tmtGolongan: string | null;
  kedudukan: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  nis: string;
  nisn: string;
  nama: string;
  kelas: string;
  jenisKelamin: string | null;
  agama: string | null;
  mapelPilihan: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveCode {
  kode: string;
  keterangan: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveFileItem {
  revisionOfId?: string | null;
  latestRevisionId?: string | null;
  id: string;
  letterId: string;
  format: 'DOCX' | 'PDF';
  filename: string;
  mimeType: string;
  size: number;
  sha256: string;
  createdAt: string;
  createdAtDisplay: string;
  letterNumber: string | null;
  applicantName: string;
  letterTypeLabel: string;
  category: Category;
  status: LetterStatus;
}

export interface ArchiveListResponse extends Paginated<ArchiveFileItem> {
  summary: { files: number; bytes: number };
}

export interface UserAccount {
  id: string;
  username: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  lastLoginDisplay: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  createdAtDisplay: string;
}
