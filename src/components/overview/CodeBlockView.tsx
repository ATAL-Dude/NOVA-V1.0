import { useMemo, useState } from 'react';
import { Check, Copy, Download, WrapText } from 'lucide-react';

const KEYWORDS = new Set([
  'import', 'export', 'from', 'as', 'default', 'const', 'let', 'var', 'function', 'return',
  'interface', 'type', 'enum', 'class', 'extends', 'implements', 'async', 'await', 'if',
  'else', 'elif', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'try',
  'catch', 'except', 'finally', 'throw', 'raise', 'new', 'true', 'false', 'True', 'False',
  'null', 'None', 'undefined', 'def', 'print', 'in', 'is', 'and', 'or', 'not', 'void',
  'int', 'float', 'bool', 'char', 'double', 'auto', 'struct', 'include', 'define', 'public',
  'private', 'protected', 'readonly', 'static', 'final', 'number', 'string', 'boolean',
  'fn', 'pub', 'mut', 'match', 'impl', 'use', 'mod', 'where', 'SELECT', 'FROM', 'WHERE',
  'ORDER', 'BY', 'LIMIT', 'INSERT', 'INTO', 'UPDATE', 'DELETE', 'JOIN', 'LEFT', 'RIGHT',
  'template', 'typename', 'namespace', 'using', 'return', 'yield', 'with', 'pass',
]);

export interface CodeBlockFile {
  name: string;
  language: string;
  code: string;
}

interface Token {
  kind: 'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'fn' | 'type' | 'decorator';
  text: string;
}

function tokenizeCode(source: string): Token[][] {
  const lines = source.split('\n');
  const out: Token[][] = [];
  let inBlockComment = false;

  for (const line of lines) {
    const tokens: Token[] = [];
    let i = 0;

    while (i < line.length) {
      if (inBlockComment) {
        const endIdx = line.indexOf('*/', i);
        if (endIdx === -1) {
          tokens.push({ kind: 'comment', text: line.slice(i) });
          i = line.length;
        } else {
          tokens.push({ kind: 'comment', text: line.slice(i, endIdx + 2) });
          i = endIdx + 2;
          inBlockComment = false;
        }
        continue;
      }

      // Multi-line comment start
      if (line.startsWith('/*', i)) {
        const endIdx = line.indexOf('*/', i + 2);
        if (endIdx === -1) {
          tokens.push({ kind: 'comment', text: line.slice(i) });
          inBlockComment = true;
          i = line.length;
        } else {
          tokens.push({ kind: 'comment', text: line.slice(i, endIdx + 2) });
          i = endIdx + 2;
        }
        continue;
      }

      // Single-line comments (// or # or --)
      if (
        line.startsWith('//', i) ||
        line.startsWith('--', i) ||
        (line[i] === '#' && (i === 0 || /\s/.test(line[i - 1])))
      ) {
        tokens.push({ kind: 'comment', text: line.slice(i) });
        break;
      }

      // Decorators / annotations (@decorator)
      if (line[i] === '@' && i + 1 < line.length && /[a-zA-Z_]/.test(line[i + 1])) {
        let j = i + 1;
        while (j < line.length && /[a-zA-Z0-9_.]/.test(line[j])) j += 1;
        tokens.push({ kind: 'decorator', text: line.slice(i, j) });
        i = j;
        continue;
      }

      // String literals
      const ch = line[i];
      if (ch === '"' || ch === "'" || ch === '`') {
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === ch) {
            j += 1;
            break;
          }
          j += 1;
        }
        tokens.push({ kind: 'string', text: line.slice(i, j) });
        i = j;
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z_]/.test(line[i - 1]))) {
        let j = i + 1;
        while (j < line.length && /[0-9._xXbBa-fA-F]/.test(line[j])) j += 1;
        tokens.push({ kind: 'number', text: line.slice(i, j) });
        i = j;
        continue;
      }

      // Identifiers / keywords / function calls / PascalCase types
      if (/[a-zA-Z_]/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j += 1;
        const word = line.slice(i, j);
        let nextNonSpace = j;
        while (nextNonSpace < line.length && line[nextNonSpace] === ' ') nextNonSpace += 1;

        if (KEYWORDS.has(word)) {
          tokens.push({ kind: 'keyword', text: word });
        } else if (line[nextNonSpace] === '(') {
          tokens.push({ kind: 'fn', text: word });
        } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word) && word.length > 1) {
          tokens.push({ kind: 'type', text: word });
        } else {
          tokens.push({ kind: 'plain', text: word });
        }
        i = j;
        continue;
      }

      // Punctuation / whitespace
      let j = i + 1;
      while (
        j < line.length &&
        !line.startsWith('//', j) &&
        !line.startsWith('/*', j) &&
        !line.startsWith('--', j) &&
        line[j] !== '#' &&
        line[j] !== '@' &&
        line[j] !== '"' &&
        line[j] !== "'" &&
        line[j] !== '`' &&
        !/[a-zA-Z0-9_]/.test(line[j])
      ) {
        j += 1;
      }
      tokens.push({ kind: 'plain', text: line.slice(i, j) });
      i = j;
    }

    out.push(tokens);
  }

  return out;
}

// High-contrast syntax colors aligned with NOVA's Carbon Black & Signal Teal palette
const tokenClassMap: Record<Token['kind'], string> = {
  plain: 'text-[var(--text-primary)]',
  comment: 'text-[#60707A] dark:text-[#6E808B] italic',
  string: 'text-[#0F766E] dark:text-[#2DD4BF]',
  number: 'text-[#B45309] dark:text-[#F59E0B]',
  keyword: 'text-[#0369A1] dark:text-[#38BDF8] font-medium',
  fn: 'text-[#0D9488] dark:text-[#14B8A6]',
  type: 'text-[#047857] dark:text-[#10B981]',
  decorator: 'text-[#B45309] dark:text-[#F59E0B]',
};

const EXT_BY_LANG: Record<string, string> = {
  typescript: 'ts',
  javascript: 'js',
  python: 'py',
  cpp: 'cpp',
  rust: 'rs',
  bash: 'sh',
  json: 'json',
  sql: 'sql',
  html: 'html',
  css: 'css',
};

function formatByteSize(text: string): string {
  const bytes = new Blob([text]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function buildCombinedBundle(files: CodeBlockFile[], bundleName?: string): string {
  const title = (bundleName || 'NOVA Project').trim();
  const header = `// ${title} — ${files.length} source files\n`;
  const sections = files.map((file) => {
    const label = file.name || `file.${EXT_BY_LANG[file.language?.toLowerCase() ?? ''] || 'txt'}`;
    return `\n// ===== ${label} (${file.language || 'text'}) =====\n${file.code || ''}\n`;
  });
  return header + sections.join('\n');
}

export function CodeBlockView({
  code,
  language = 'typescript',
  filename,
  allFiles,
  bundleName,
}: {
  code: string;
  language?: string;
  filename?: string;
  allFiles?: CodeBlockFile[];
  bundleName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);

  const lines = useMemo(() => {
    const raw = code || '// Empty code snippet';
    return tokenizeCode(raw);
  }, [code]);

  const fileSizeLabel = useMemo(() => formatByteSize(code || ''), [code]);
  const lineCount = lines.length;
  const hasMultipleFiles = Boolean(allFiles && allFiles.length > 1);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleCopyAll = async () => {
    if (!allFiles || allFiles.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildCombinedBundle(allFiles, bundleName));
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1800);
    } catch {
      setCopiedAll(false);
    }
  };

  const triggerDownload = (content: string, downloadName: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName.replace(/[^a-zA-Z0-9_.-]/g, '_');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownload = () => {
    const ext = EXT_BY_LANG[language?.toLowerCase() ?? ''] || 'txt';
    triggerDownload(code, filename || `snippet.${ext}`);
  };

  const handleDownloadAll = () => {
    if (!allFiles || allFiles.length === 0) return;
    const base = (bundleName || 'nova_project').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    triggerDownload(buildCombinedBundle(allFiles, bundleName), `${base || 'nova_project'}_all_files.txt`);
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 font-mono text-xs tabular-nums">
          {filename && (
            <span className="font-medium text-[var(--text-primary)] truncate max-w-[240px]">
              {filename}
            </span>
          )}
          <span className="text-[var(--text-muted)] lowercase">
            {filename ? `· ${language || 'text'}` : (language || 'text')}
          </span>
          <span className="text-[var(--text-muted)]">
            · {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
          <span className="text-[var(--text-muted)]">· {fileSizeLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setWordWrap((prev) => !prev)}
            aria-pressed={wordWrap}
            className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              wordWrap
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Toggle word wrap"
          >
            <WrapText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{wordWrap ? 'Wrapped' : 'Wrap'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
            title="Download active file"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--success)]" aria-hidden="true" />
                <span className="text-[var(--success)]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>

          {hasMultipleFiles && (
            <>
              <span aria-hidden="true" className="h-3.5 w-px bg-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => void handleCopyAll()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedAll ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--success)]" aria-hidden="true" />
                    <span className="text-[var(--success)]">All Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy All ({allFiles!.length})</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadAll}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
                title="Download all project files as a single bundle"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download All</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto p-4 bg-[var(--canvas)]">
        <pre className="font-mono text-[13px] leading-[1.7] m-0">
          <code>
            {lines.map((tokens, lineIndex) => (
              <div key={lineIndex} className="flex items-start">
                <span
                  aria-hidden="true"
                  className="select-none w-9 pr-4 text-right text-[var(--text-muted)]/70 tabular-nums shrink-0"
                >
                  {lineIndex + 1}
                </span>
                <span
                  className={`flex-1 min-w-0 ${
                    wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  }`}
                >
                  {tokens.length === 0 ? (
                    ' '
                  ) : (
                    tokens.map((tok, tokIdx) => (
                      <span key={tokIdx} className={tokenClassMap[tok.kind]}>
                        {tok.text}
                      </span>
                    ))
                  )}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
