import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { isValidHttpUrl, sanitizeId } from '../types/overview';
import type {
  DeepSearchExtractedRow,
  GoogleSearchResponse,
  ResearchSource,
  SavedResearchReport,
  SmartMatchCatalogItem,
  SmartMatchMediaPayload,
  SmartMatchResponse,
  SqlCellValue,
  SqlColumnDef,
  SqlColumnType,
  SqlTableRow,
  SqlTableSchema,
  SqlVisibility,
} from '../types/sqlData';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toTimestampMs(val: unknown): number {
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function encodeColumnDefs(cols: SqlColumnDef[]): string[] {
  return cols
    .slice(0, 15)
    .map((c) => {
      const safeKey = c.key.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z]+/, 'col_').slice(0, 24) || 'field';
      const safeLabel = c.label.replace(/[:]/g, ' ').trim().slice(0, 24) || safeKey;
      const safeType: SqlColumnType =
        c.type === 'number' || c.type === 'boolean' || c.type === 'url' ? c.type : 'text';
      return `${safeKey}:${safeType}:${safeLabel}`.slice(0, 60);
    });
}

export function decodeColumnDefs(raw: unknown): SqlColumnDef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const parts = String(entry ?? '').split(':');
      const key = (parts[0] ?? '').trim() || 'col';
      const typeRaw = (parts[1] ?? 'text').trim();
      const type: SqlColumnType =
        typeRaw === 'number' || typeRaw === 'boolean' || typeRaw === 'url' ? typeRaw : 'text';
      const label = (parts.slice(2).join(':') || key).trim();
      return { key, type, label };
    })
    .filter((c) => c.key);
}

export function sanitizeSqlTableName(raw: string): string {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, 60);
  return normalized || 'custom_dataset';
}

function mapSqlTableDoc(id: string, data: Record<string, unknown>): SqlTableSchema {
  const vis: SqlVisibility =
    data.visibility === 'team' || data.visibility === 'private' ? data.visibility : 'public';
  return {
    id,
    name: String(data.name ?? id),
    description: String(data.description ?? ''),
    columns: decodeColumnDefs(data.columns),
    visibility: vis,
    ownerUid: String(data.ownerUid ?? ''),
    ownerName: String(data.ownerName ?? 'NOVA Member'),
    rowCount: typeof data.rowCount === 'number' ? data.rowCount : 0,
    createdAtMs: toTimestampMs(data.createdAt),
    updatedAtMs: toTimestampMs(data.updatedAt),
  };
}

export async function fetchAccessibleSqlTables(
  user: User | null,
  isStaff: boolean,
  authToken?: string | null
): Promise<SqlTableSchema[]> {
  const colRef = collection(db, 'sql_tables');
  const queries = [query(colRef, where('visibility', '==', 'public'), limit(40))];

  if (user && user.emailVerified) {
    queries.push(query(colRef, where('ownerUid', '==', user.uid), limit(40)));
    if (isStaff) {
      queries.push(query(colRef, where('visibility', '==', 'team'), limit(40)));
    }
  }

  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const [firestoreResults, serverRes] = await Promise.all([
    Promise.allSettled(queries.map((q) => getDocs(q))),
    fetch('/api/db/sql-tables', { headers })
      .then((r) => (r.ok ? (r.json() as Promise<{ tables?: SqlTableSchema[] }>) : { tables: [] }))
      .catch(() => ({ tables: [] })),
  ]);

  const byId = new Map<string, SqlTableSchema>();

  for (const tbl of serverRes.tables ?? []) {
    if (tbl && tbl.id) {
      byId.set(tbl.id, tbl);
    }
  }

  for (const res of firestoreResults) {
    if (res.status === 'fulfilled') {
      for (const snap of res.value.docs) {
        byId.set(snap.id, mapSqlTableDoc(snap.id, snap.data() as Record<string, unknown>));
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
}

export async function fetchSqlTableRows(
  tableId: string,
  authToken?: string | null
): Promise<SqlTableRow[]> {
  if (tableId.startsWith('srv_')) {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(`/api/db/sql-tables/${encodeURIComponent(tableId)}/rows`, { headers });
    if (!res.ok) return [];
    const data = (await res.json()) as { rows?: SqlTableRow[] };
    return Array.isArray(data.rows) ? data.rows : [];
  }

  const safeId = sanitizeId(tableId);
  const path = `sql_tables/${safeId}/rows`;
  try {
    const snap = await getDocs(query(collection(db, 'sql_tables', safeId, 'rows'), limit(200)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawCells =
          data.cells && typeof data.cells === 'object' ? (data.cells as Record<string, unknown>) : {};
        const cells: Record<string, SqlCellValue> = {};
        for (const [k, v] of Object.entries(rawCells)) {
          if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
            cells[k] = v;
          } else if (v != null) {
            cells[k] = String(v);
          }
        }
        return {
          id: d.id,
          cells,
          authorUid: String(data.authorUid ?? ''),
          createdAtMs: toTimestampMs(data.createdAt),
          updatedAtMs: toTimestampMs(data.updatedAt),
        } satisfies SqlTableRow;
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSqlTable(
  actor: User | null,
  input: {
    name: string;
    description: string;
    columns: SqlColumnDef[];
    visibility: SqlVisibility;
  },
  authToken?: string | null
): Promise<SqlTableSchema> {
  if (authToken || !actor) {
    if (!authToken) {
      throw new Error('Sign in with your Gmail ID and password to create SQL tables.');
    }
    const res = await fetch('/api/db/sql-tables', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as { table?: SqlTableSchema; error?: string };
    if (!res.ok || !body.table) {
      throw new Error(body.error || 'Could not create SQL table.');
    }
    return body.table;
  }

  const tableId = sanitizeId(makeDocId('tbl'));
  const path = `sql_tables/${tableId}`;
  const cleanName = sanitizeSqlTableName(input.name);
  const cleanDesc = input.description.trim().slice(0, 300);
  const encodedCols = encodeColumnDefs(input.columns);
  const ownerName = (actor.displayName || actor.email?.split('@')[0] || 'NOVA User').slice(0, 100);

  try {
    await setDoc(doc(db, 'sql_tables', tableId), {
      name: cleanName,
      description: cleanDesc,
      columns: encodedCols,
      visibility: input.visibility,
      ownerUid: actor.uid,
      ownerName,
      rowCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: tableId,
    name: cleanName,
    description: cleanDesc,
    columns: decodeColumnDefs(encodedCols),
    visibility: input.visibility,
    ownerUid: actor.uid,
    ownerName,
    rowCount: 0,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function deleteSqlTable(tableId: string, authToken?: string | null): Promise<void> {
  if (tableId.startsWith('srv_')) {
    if (!authToken) throw new Error('Sign in first to delete this SQL table.');
    const res = await fetch(`/api/db/sql-tables/${encodeURIComponent(tableId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Could not delete SQL table.');
    }
    return;
  }

  const safeId = sanitizeId(tableId);
  const path = `sql_tables/${safeId}`;
  try {
    const existingRows = await getDocs(query(collection(db, 'sql_tables', safeId, 'rows'), limit(200)));
    if (!existingRows.empty) {
      const batch = writeBatch(db);
      for (const rowDoc of existingRows.docs) {
        batch.delete(rowDoc.ref);
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'sql_tables', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function sanitizeCells(cells: Record<string, SqlCellValue>): Record<string, SqlCellValue> {
  const cleaned: Record<string, SqlCellValue> = {};
  const entries = Object.entries(cells).slice(0, 15);
  for (const [k, v] of entries) {
    const safeKey = k.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    if (!safeKey) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      cleaned[safeKey] = v;
    } else if (typeof v === 'boolean') {
      cleaned[safeKey] = v;
    } else {
      cleaned[safeKey] = String(v ?? '').slice(0, 1200);
    }
  }
  return cleaned;
}

export async function insertSqlRowsBatch(
  actor: User | null,
  table: SqlTableSchema,
  rowsCells: Record<string, SqlCellValue>[],
  authToken?: string | null
): Promise<void> {
  if (table.id.startsWith('srv_') || !actor) {
    if (!authToken) throw new Error('Sign in first to insert rows.');
    const res = await fetch(`/api/db/sql-tables/${encodeURIComponent(table.id)}/rows`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ rows: rowsCells.slice(0, 50) }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Failed to insert rows.');
    }
    return;
  }

  const safeTableId = sanitizeId(table.id);
  const path = `sql_tables/${safeTableId}/rows`;
  const clipped = rowsCells.slice(0, 50);
  if (clipped.length === 0) return;

  try {
    const batch = writeBatch(db);
    for (const cells of clipped) {
      const rowId = sanitizeId(makeDocId('row'));
      batch.set(doc(db, 'sql_tables', safeTableId, 'rows', rowId), {
        cells: sanitizeCells(cells),
        authorUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await updateDoc(doc(db, 'sql_tables', safeTableId), {
      rowCount: Math.min(10000, Math.max(0, table.rowCount + clipped.length)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSqlRow(
  table: SqlTableSchema,
  rowId: string,
  authToken?: string | null
): Promise<void> {
  if (table.id.startsWith('srv_')) {
    if (!authToken) throw new Error('Sign in first to delete rows.');
    const res = await fetch(
      `/api/db/sql-tables/${encodeURIComponent(table.id)}/rows/${encodeURIComponent(rowId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Failed to delete row.');
    }
    return;
  }

  const safeTableId = sanitizeId(table.id);
  const safeRowId = sanitizeId(rowId);
  const path = `sql_tables/${safeTableId}/rows/${safeRowId}`;
  try {
    await deleteDoc(doc(db, 'sql_tables', safeTableId, 'rows', safeRowId));
    await updateDoc(doc(db, 'sql_tables', safeTableId), {
      rowCount: Math.max(0, table.rowCount - 1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleSqlDatasets(
  actor: User | null,
  authToken?: string | null
): Promise<SqlTableSchema> {
  const table = await createSqlTable(
    actor,
    {
      name: 'hardware_benchmarks',
      description: 'Actuator torque, LiDAR throughput, and thermal benchmark records stored in NOVA DB.',
      visibility: 'public',
      columns: [
        { key: 'subsystem', label: 'Subsystem', type: 'text' },
        { key: 'metric', label: 'Metric', type: 'text' },
        { key: 'value', label: 'Measured Value', type: 'number' },
        { key: 'unit', label: 'Unit', type: 'text' },
        { key: 'status', label: 'Status', type: 'text' },
      ],
    },
    authToken
  );

  await insertSqlRowsBatch(
    actor,
    table,
    [
      { subsystem: 'Kestrel Actuator', metric: 'Peak Torque', value: 42.5, unit: 'Nm', status: 'Verified' },
      { subsystem: 'Kestrel Actuator', metric: 'FOC Loop Rate', value: 20, unit: 'kHz', status: 'Verified' },
      { subsystem: 'Helios LiDAR', metric: 'Point Cloud Rate', value: 320, unit: 'kpts/s', status: 'Prototype' },
      { subsystem: 'Helios LiDAR', metric: 'Max Range', value: 65, unit: 'm', status: 'Verified' },
      { subsystem: 'Nova Core Bus', metric: 'CAN-FD Latency', value: 0.42, unit: 'ms', status: 'Live' },
    ],
    authToken
  );

  return { ...table, rowCount: 5 };
}

export async function fetchResearchReports(
  user: User | null,
  isStaff: boolean,
  authToken?: string | null
): Promise<SavedResearchReport[]> {
  const colRef = collection(db, 'research_reports');
  const queries = [query(colRef, where('visibility', '==', 'public'), limit(25))];

  if (user && user.emailVerified) {
    queries.push(query(colRef, where('ownerUid', '==', user.uid), limit(25)));
    if (isStaff) {
      queries.push(query(colRef, where('visibility', '==', 'team'), limit(25)));
    }
  }

  const headers: Record<string, string> = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const [firestoreResults, serverRes] = await Promise.all([
    Promise.allSettled(queries.map((q) => getDocs(q))),
    fetch('/api/db/reports', { headers })
      .then((r) => (r.ok ? (r.json() as Promise<{ reports?: SavedResearchReport[] }>) : { reports: [] }))
      .catch(() => ({ reports: [] })),
  ]);

  const byId = new Map<string, SavedResearchReport>();

  for (const rep of serverRes.reports ?? []) {
    if (rep && rep.id) {
      byId.set(rep.id, rep);
    }
  }

  for (const res of firestoreResults) {
    if (res.status === 'fulfilled') {
      for (const snap of res.value.docs) {
        const d = snap.data();
        const mode = d.mode === 'smart' || d.mode === 'deep' ? d.mode : 'google';
        const vis: SqlVisibility =
          d.visibility === 'team' || d.visibility === 'private' ? d.visibility : 'public';
        const sources: ResearchSource[] = Array.isArray(d.sources)
          ? d.sources
              .filter(
                (s: unknown): s is { title: string; url: string } =>
                  Boolean(s && typeof s === 'object' && 'url' in s && isValidHttpUrl(String((s as { url: unknown }).url)))
              )
              .map((s) => ({
                title: String(s.title ?? s.url).slice(0, 200),
                url: String(s.url).slice(0, 1024),
              }))
              .slice(0, 12)
          : [];

        byId.set(snap.id, {
          id: snap.id,
          mode,
          query: String(d.query ?? ''),
          summary: String(d.summary ?? ''),
          sources,
          visibility: vis,
          ownerUid: String(d.ownerUid ?? ''),
          ownerName: String(d.ownerName ?? 'NOVA User'),
          createdAtMs: toTimestampMs(d.createdAt),
        });
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
}

export async function saveResearchReport(
  actor: User | null,
  input: {
    mode: 'smart' | 'google' | 'deep';
    query: string;
    summary: string;
    sources: ResearchSource[];
    visibility: SqlVisibility;
  },
  authToken?: string | null
): Promise<SavedResearchReport> {
  if (authToken || !actor) {
    if (!authToken) {
      throw new Error('Sign in with your Gmail ID and password to save reports.');
    }
    const res = await fetch('/api/db/reports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(input),
    });
    const body = (await res.json()) as { report?: SavedResearchReport; error?: string };
    if (!res.ok || !body.report) {
      throw new Error(body.error || 'Could not save search report.');
    }
    return body.report;
  }

  const reportId = sanitizeId(makeDocId('rep'));
  const path = `research_reports/${reportId}`;
  const cleanSources = input.sources
    .filter((s) => isValidHttpUrl(s.url))
    .slice(0, 12)
    .map((s) => ({
      title: (s.title || s.url).trim().slice(0, 200),
      url: s.url.trim().slice(0, 1024),
    }));
  const ownerName = (actor.displayName || actor.email?.split('@')[0] || 'NOVA User').slice(0, 100);
  const cleanQuery = input.query.trim().slice(0, 400);
  const cleanSummary = input.summary.trim().slice(0, 20000);

  try {
    await setDoc(doc(db, 'research_reports', reportId), {
      mode: input.mode,
      query: cleanQuery,
      summary: cleanSummary,
      sources: cleanSources,
      visibility: input.visibility,
      ownerUid: actor.uid,
      ownerName,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: reportId,
    mode: input.mode,
    query: cleanQuery,
    summary: cleanSummary,
    sources: cleanSources,
    visibility: input.visibility,
    ownerUid: actor.uid,
    ownerName,
    createdAtMs: Date.now(),
  };
}

export async function deleteResearchReport(
  reportId: string,
  authToken?: string | null
): Promise<void> {
  if (reportId.startsWith('srv_')) {
    if (!authToken) throw new Error('Sign in first to delete this report.');
    const res = await fetch(`/api/db/reports/${encodeURIComponent(reportId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Could not delete search report.');
    }
    return;
  }

  const safeId = sanitizeId(reportId);
  try {
    await deleteDoc(doc(db, 'research_reports', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `research_reports/${safeId}`);
  }
}

// ---------- SERVER-SIDE GEMINI SEARCH API CLIENT ----------
export async function runSmartMatchSearch(
  queryText: string,
  items: SmartMatchCatalogItem[],
  media?: SmartMatchMediaPayload | null
): Promise<SmartMatchResponse> {
  const res = await fetch('/api/search/smart-match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: queryText,
      items,
      ...(media ? { media } : {}),
    }),
  });
  const body = (await res.json()) as SmartMatchResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Smart Search & Match failed.');
  }
  return body;
}

export async function runGoogleSearchData(queryText: string): Promise<GoogleSearchResponse> {
  const res = await fetch('/api/search/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: queryText }),
  });
  const body = (await res.json()) as GoogleSearchResponse & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Google Search request failed.');
  }
  return body;
}

export async function runDeepSearchStream(
  queryText: string,
  focusUrls: string[],
  handlers: {
    onThought?: (text: string) => void;
    onDelta?: (text: string) => void;
    onComplete?: (payload: {
      answer: string;
      sources: ResearchSource[];
      extractedRows: DeepSearchExtractedRow[];
    }) => void;
  }
): Promise<void> {
  const res = await fetch('/api/search/deep', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: queryText, focusUrls }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'Deep Search stream failed.');
  }

  if (!res.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr) as Record<string, unknown>;
      if (eventName === 'thought' && typeof parsed.text === 'string') {
        handlers.onThought?.(parsed.text);
      } else if (eventName === 'delta' && typeof parsed.text === 'string') {
        handlers.onDelta?.(parsed.text);
      } else if (eventName === 'complete') {
        handlers.onComplete?.({
          answer: String(parsed.answer ?? ''),
          sources: Array.isArray(parsed.sources) ? (parsed.sources as ResearchSource[]) : [],
          extractedRows: Array.isArray(parsed.extractedRows)
            ? (parsed.extractedRows as DeepSearchExtractedRow[])
            : [],
        });
      } else if (eventName === 'error') {
        throw new Error(String(parsed.error ?? 'Deep Search encountered an error.'));
      }
    }
  }
}
