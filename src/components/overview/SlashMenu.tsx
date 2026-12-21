import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckSquare,
  ChevronRight,
  Code2,
  GitBranch,
  Heading,
  Image as ImageIcon,
  Link2,
  List,
  Minus,
  Type,
} from 'lucide-react';
import type { BlockType } from '../../types/overview';

export interface BlockMenuItem {
  type: BlockType;
  label: string;
  description: string;
  keywords: string;
  icon: typeof Type;
}

export const BLOCK_MENU_ITEMS: BlockMenuItem[] = [
  {
    type: 'heading',
    label: 'Heading',
    description: 'Section title (H1, H2, or H3)',
    keywords: 'title h1 h2 h3 section header',
    icon: Heading,
  },
  {
    type: 'text',
    label: 'Text',
    description: 'Editorial paragraph or note',
    keywords: 'paragraph body copy prose write',
    icon: Type,
  },
  {
    type: 'checklist',
    label: 'Checklist',
    description: 'Trackable to-do and sprint items',
    keywords: 'check todo task checkbox progress',
    icon: CheckSquare,
  },
  {
    type: 'list',
    label: 'List',
    description: 'Bulleted or numbered engineering list',
    keywords: 'bullet numbered ordered unordered points',
    icon: List,
  },
  {
    type: 'toggle',
    label: 'Toggle Block',
    description: 'Collapsible details with summary title',
    keywords: 'collapse expand accordion details dropdown',
    icon: ChevronRight,
  },
  {
    type: 'link',
    label: 'Link Card',
    description: 'External bookmark with title & summary',
    keywords: 'url docs bookmark website external',
    icon: Link2,
  },
  {
    type: 'github',
    label: 'GitHub Repository',
    description: 'Embed repo card with live metadata',
    keywords: 'git repo code open source stars',
    icon: GitBranch,
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Paste an HTTPS URL or upload a photo',
    keywords: 'photo picture media upload figure',
    icon: ImageIcon,
  },
  {
    type: 'code',
    label: 'Code Snippet',
    description: 'Syntax-highlighted code with download',
    keywords: 'snippet program script typescript python',
    icon: Code2,
  },
  {
    type: 'callout',
    label: 'Callout',
    description: 'Highlighted info, note, or warning box',
    keywords: 'note alert tip warning info',
    icon: AlertCircle,
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Clean horizontal section rule',
    keywords: 'line separator rule hr break',
    icon: Minus,
  },
];

export function filterBlockMenuItems(rawQuery: string): BlockMenuItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return BLOCK_MENU_ITEMS;
  return BLOCK_MENU_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.type.toLowerCase().includes(q) ||
      item.keywords.includes(q)
  );
}

export function SlashMenu({
  onSelect,
  onClose,
  initialQuery = '',
  externalQuery,
  highlightedIndex,
}: {
  onSelect: (type: BlockType) => void;
  onClose: () => void;
  initialQuery?: string;
  externalQuery?: string;
  highlightedIndex?: number;
}) {
  const isInlineControlled = externalQuery !== undefined;
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isInlineControlled) return;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [isInlineControlled]);

  const effectiveQuery = isInlineControlled ? externalQuery : query;

  const filtered = useMemo(() => filterBlockMenuItems(effectiveQuery), [effectiveQuery]);

  useEffect(() => {
    setActiveIndex(0);
  }, [effectiveQuery]);

  const safeIndex =
    filtered.length === 0
      ? 0
      : typeof highlightedIndex === 'number'
      ? Math.max(0, Math.min(filtered.length - 1, highlightedIndex))
      : Math.max(0, Math.min(filtered.length - 1, activeIndex));

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (event.key === 'Enter' && filtered[safeIndex]) {
      event.preventDefault();
      onSelect(filtered[safeIndex].type);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 4, scale: 0.98 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      role="listbox"
      aria-label="Insert block"
      className="z-30 w-full max-w-xs rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-2xl overflow-hidden"
    >
      {isInlineControlled ? (
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>
            Filter:{' '}
            <code className="font-mono text-[var(--accent)]">
              /{externalQuery || '…'}
            </code>
          </span>
          <span className="font-mono">Enter to insert</span>
        </div>
      ) : (
        <div className="px-3 py-2 border-b border-[var(--border-subtle)]">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Filter blocks…"
            className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
        </div>
      )}
      <div className="max-h-72 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <p className="py-5 text-center text-xs text-[var(--text-muted)]">No matching block type</p>
        ) : (
          filtered.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === safeIndex;
            return (
              <button
                key={item.type}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  // Prevent textarea blur before selection triggers
                  if (isInlineControlled) e.preventDefault();
                }}
                onClick={() => onSelect(item.type)}
                className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  active ? 'bg-[var(--surface-elevated)]' : 'hover:bg-[var(--surface-elevated)]'
                }`}
              >
                <div className="w-8 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </motion.div>
  );
}
