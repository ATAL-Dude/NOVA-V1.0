export type SqlColumnType = 'text' | 'number' | 'boolean' | 'url';

export type SqlVisibility = 'public' | 'team' | 'private';

export interface SqlColumnDef {
  key: string;
  label: string;
  type: SqlColumnType;
}

export interface SqlTableSchema {
  id: string;
  name: string;
  description: string;
  columns: SqlColumnDef[];
  visibility: SqlVisibility;
  ownerUid: string;
  ownerName: string;
  rowCount: number;
  isVirtual?: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type SqlCellValue = string | number | boolean;

export interface SqlTableRow {
  id: string;
  cells: Record<string, SqlCellValue>;
  authorUid: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface SqlQueryResult {
  columns: string[];
  rows: Record<string, SqlCellValue>[];
  summary: string;
  tableName: string;
  error?: string;
}

export interface ResearchSource {
  title: string;
  url: string;
}

export interface SmartMatchCatalogItem {
  id: string;
  kind: 'project' | 'team' | 'release' | 'sql_row' | 'sql_table';
  title: string;
  subtitle: string;
  tags: string[];
  body: string;
  route?: 'projects' | 'team' | 'updates' | 'search';
  refId?: string;
}

export interface SmartMatchHit {
  id: string;
  kind: string;
  title: string;
  score: number;
  reason: string;
  matchedKeywords: string[];
}

export interface SmartMatchMediaPayload {
  data: string;
  mimeType: string;
  name: string;
}

export interface SmartMatchResponse {
  intentSummary: string;
  suggestedSqlHint: string;
  matches: SmartMatchHit[];
}

export interface GoogleSearchResponse {
  answer: string;
  sources: ResearchSource[];
  searchQueries: string[];
}

export interface DeepSearchExtractedRow {
  topic: string;
  metric: string;
  value: string;
  source_url: string;
}

export interface SavedResearchReport {
  id: string;
  mode: 'smart' | 'google' | 'deep';
  query: string;
  summary: string;
  sources: ResearchSource[];
  visibility: SqlVisibility;
  ownerUid: string;
  ownerName: string;
  createdAtMs?: number;
}
