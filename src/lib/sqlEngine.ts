import type { SqlCellValue, SqlQueryResult } from '../types/sqlData';

export interface QueryableSqlTable {
  name: string;
  columns: string[];
  rows: Record<string, SqlCellValue>[];
}

interface WherePredicate {
  column: string;
  operator: '=' | '!=' | '<>' | '>=' | '<=' | '>' | '<' | 'LIKE';
  value: string;
}

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitTopLevel(expr: string, keyword: 'AND' | 'OR'): string[] {
  const parts: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  const upper = expr.toUpperCase();
  const token = ` ${keyword} `;

  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble && upper.slice(i, i + token.length) === token) {
      parts.push(current.trim());
      current = '';
      i += token.length - 1;
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parsePredicate(rawClause: string): WherePredicate | null {
  const match = rawClause
    .trim()
    .match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*(>=|<=|!=|<>|=|>|<|LIKE)\s*(.+)$/i);
  if (!match) return null;
  const op = match[2].toUpperCase() as WherePredicate['operator'];
  return {
    column: match[1],
    operator: op,
    value: stripQuotes(match[3]),
  };
}

function matchesPredicate(row: Record<string, SqlCellValue>, predicate: WherePredicate): boolean {
  const matchedKey = Object.keys(row).find(
    (k) => k.toLowerCase() === predicate.column.toLowerCase()
  );
  const cell = matchedKey ? row[matchedKey] : '';
  const cellStr = String(cell ?? '');
  const targetStr = predicate.value;

  const cellNum = Number(cellStr);
  const targetNum = Number(targetStr);
  const bothNumeric =
    cellStr.trim() !== '' &&
    targetStr.trim() !== '' &&
    !Number.isNaN(cellNum) &&
    !Number.isNaN(targetNum);

  switch (predicate.operator) {
    case '=':
      return bothNumeric
        ? cellNum === targetNum
        : cellStr.toLowerCase() === targetStr.toLowerCase();
    case '!=':
    case '<>':
      return bothNumeric
        ? cellNum !== targetNum
        : cellStr.toLowerCase() !== targetStr.toLowerCase();
    case '>':
      return bothNumeric ? cellNum > targetNum : cellStr.toLowerCase() > targetStr.toLowerCase();
    case '>=':
      return bothNumeric ? cellNum >= targetNum : cellStr.toLowerCase() >= targetStr.toLowerCase();
    case '<':
      return bothNumeric ? cellNum < targetNum : cellStr.toLowerCase() < targetStr.toLowerCase();
    case '<=':
      return bothNumeric ? cellNum <= targetNum : cellStr.toLowerCase() <= targetStr.toLowerCase();
    case 'LIKE': {
      const escaped = targetStr
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*')
        .replace(/_/g, '.');
      return new RegExp(`^${escaped}$`, 'i').test(cellStr);
    }
    default:
      return false;
  }
}

function evaluateWhere(row: Record<string, SqlCellValue>, whereClause: string): boolean {
  const orGroups = splitTopLevel(whereClause, 'OR');
  return orGroups.some((group) => {
    const andClauses = splitTopLevel(group, 'AND');
    return andClauses.every((clause) => {
      const parsed = parsePredicate(clause);
      return parsed ? matchesPredicate(row, parsed) : true;
    });
  });
}

export function executeSqlQuery(
  rawSql: string,
  tables: QueryableSqlTable[]
): SqlQueryResult {
  const cleaned = rawSql.trim().replace(/;+\s*$/, '');
  if (!cleaned) {
    return {
      columns: [],
      rows: [],
      summary: '',
      tableName: '',
      error: 'Enter a SQL query (for example: SELECT * FROM projects LIMIT 10).',
    };
  }

  if (/^SHOW\s+TABLES$/i.test(cleaned)) {
    return {
      tableName: 'information_schema',
      columns: ['table_name', 'column_count', 'row_count'],
      rows: tables.map((t) => ({
        table_name: t.name,
        column_count: t.columns.length,
        row_count: t.rows.length,
      })),
      summary: `Found ${tables.length} queryable tables.`,
    };
  }

  const descMatch = cleaned.match(/^(?:DESCRIBE|DESC)\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
  if (descMatch) {
    const table = tables.find((t) => t.name.toLowerCase() === descMatch[1].toLowerCase());
    if (!table) {
      return {
        columns: [],
        rows: [],
        summary: '',
        tableName: descMatch[1],
        error: `Unknown table "${descMatch[1]}". Run SHOW TABLES to list available tables.`,
      };
    }
    return {
      tableName: table.name,
      columns: ['column_name', 'sample_value'],
      rows: table.columns.map((col) => ({
        column_name: col,
        sample_value: String(table.rows[0]?.[col] ?? ''),
      })),
      summary: `${table.name} has ${table.columns.length} columns and ${table.rows.length} rows.`,
    };
  }

  const selectRegex =
    /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i;

  const match = cleaned.match(selectRegex);
  if (!match) {
    return {
      columns: [],
      rows: [],
      summary: '',
      tableName: '',
      error:
        'Supported syntax: SELECT cols FROM table [WHERE condition] [ORDER BY col ASC|DESC] [LIMIT n], SHOW TABLES, or DESCRIBE table.',
    };
  }

  const [, selectColsRaw, tableNameRaw, whereRaw, orderColRaw, orderDirRaw, limitRaw] = match;
  const table = tables.find((t) => t.name.toLowerCase() === tableNameRaw.toLowerCase());

  if (!table) {
    return {
      columns: [],
      rows: [],
      summary: '',
      tableName: tableNameRaw,
      error: `Table "${tableNameRaw}" not found. Available tables: ${tables.map((t) => t.name).join(', ')}.`,
    };
  }

  let filtered = [...table.rows];
  if (whereRaw && whereRaw.trim()) {
    filtered = filtered.filter((row) => evaluateWhere(row, whereRaw.trim()));
  }

  if (orderColRaw) {
    const dir = (orderDirRaw ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
    const targetKey =
      table.columns.find((c) => c.toLowerCase() === orderColRaw.toLowerCase()) ?? orderColRaw;
    filtered.sort((a, b) => {
      const av = a[targetKey] ?? '';
      const bv = b[targetKey] ?? '';
      const an = Number(av);
      const bn = Number(bv);
      if (String(av).trim() !== '' && String(bv).trim() !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) {
        return (an - bn) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  const limitNum = limitRaw ? Math.max(1, Math.min(500, Number(limitRaw))) : 100;
  filtered = filtered.slice(0, limitNum);

  let selectedColumns: string[] = [];
  if (selectColsRaw.trim() === '*') {
    selectedColumns = table.columns;
  } else {
    const requested = selectColsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    selectedColumns = requested.map(
      (reqCol) => table.columns.find((c) => c.toLowerCase() === reqCol.toLowerCase()) ?? reqCol
    );
  }

  const projectedRows = filtered.map((row) => {
    const out: Record<string, SqlCellValue> = {};
    for (const col of selectedColumns) {
      out[col] = row[col] ?? '';
    }
    return out;
  });

  return {
    tableName: table.name,
    columns: selectedColumns,
    rows: projectedRows,
    summary: `${projectedRows.length} row${projectedRows.length === 1 ? '' : 's'} returned from ${table.name}.`,
  };
}
