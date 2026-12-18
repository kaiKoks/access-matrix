import React, { useEffect, useRef, useState } from 'react';
import { Search, X, AtSign, SlidersHorizontal } from 'lucide-react';
import { useMatrixStore } from '@/store/useMatrixStore';
import { useCatalogQuery } from '@/hooks/useMatrixQueries';
import type { SavedMatrixSystem, DetectedColumn } from '@/types/matrix';
import { formatMatrixTag, SYNTAX_SHORTCUTS } from '@/utils/matrixFilter';

export function MatrixSearch() {
  const searchQuery = useMatrixStore((s) => s.searchQuery);
  const { setSearchQuery } = useMatrixStore.getState();
  const { data: catalog, groups: visibleGroups } = useCatalogQuery();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mentionMenuRef = useRef<HTMLDivElement>(null);
  const syntaxMenuRef = useRef<HTMLDivElement>(null);

  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartPos, setMentionStartPos] = useState<number>(0);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [syntaxHelpOpen, setSyntaxHelpOpen] = useState(false);

  const availableColumns: DetectedColumn[] = [];
  const seenTitles = new Set<string>();
  if (syntaxHelpOpen)
    visibleGroups.forEach((g) => {
      g.columns.forEach((c) => {
        if (!seenTitles.has(c.headerTitle)) {
          seenTitles.add(c.headerTitle);
          availableColumns.push(c);
        }
      });
    });

  const qNormalized = mentionQuery.toLowerCase().replace(/_/g, ' ');
  const filteredMentions = mentionOpen
    ? catalog.filter(
        (sys) =>
          sys.name.toLowerCase().includes(qNormalized) ||
          formatMatrixTag(sys.name).toLowerCase().includes(mentionQuery.toLowerCase())
      )
    : [];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        mentionMenuRef.current &&
        !mentionMenuRef.current.contains(target) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(target)
      ) {
        setMentionOpen(false);
      }
      if (
        syntaxMenuRef.current &&
        !syntaxMenuRef.current.contains(target) &&
        searchInputRef.current &&
        !searchInputRef.current.contains(target)
      ) {
        setSyntaxHelpOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const cursorPos = e.target.selectionStart ?? val.length;
    setSearchQuery(val);

    const textBeforeCursor = val.slice(0, cursorPos);
    const match = textBeforeCursor.match(/(?:^|\s)@([^\s@]*)$/);

    if (match) {
      const atIndex = textBeforeCursor.lastIndexOf('@');
      setMentionOpen(true);
      setSyntaxHelpOpen(false);
      setMentionQuery(match[1]);
      setMentionStartPos(atIndex);
      setSelectedIndex(0);
    } else {
      setMentionOpen(false);
    }
  };

  const insertMention = (sys: SavedMatrixSystem) => {
    const input = searchInputRef.current;
    const tag = `@${formatMatrixTag(sys.name)} `;
    const cursorPos = input?.selectionStart ?? searchQuery.length;

    const before = searchQuery.slice(0, mentionStartPos);
    const after = searchQuery.slice(cursorPos);
    const nextValue = `${before}${tag}${after}`;

    setSearchQuery(nextValue);
    setMentionOpen(false);

    setTimeout(() => {
      if (input) {
        input.focus();
        const newCursor = before.length + tag.length;
        input.setSelectionRange(newCursor, newCursor);
      }
    }, 0);
  };

  const insertSyntaxToken = (token: string) => {
    const input = searchInputRef.current;
    const trimmed = searchQuery.trimEnd();
    const nextValue = trimmed ? `${trimmed} ${token}` : token;
    setSearchQuery(nextValue);
    setSyntaxHelpOpen(false);

    setTimeout(() => {
      if (input) {
        input.focus();
        input.setSelectionRange(nextValue.length, nextValue.length);
      }
    }, 0);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!mentionOpen || filteredMentions.length === 0) {
      if (e.key === 'Escape') setSyntaxHelpOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filteredMentions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredMentions.length) % filteredMentions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertMention(filteredMentions[selectedIndex] ?? filteredMentions[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMentionOpen(false);
    }
  };

  return (
    <div className="relative">
      <Search className="w-4 h-4 absolute left-3 top-2 text-rao-grey pointer-events-none" />
      <input
        ref={searchInputRef}
        type="text"
        placeholder="Поиск: src:10.194 dst:sber tcp:443 @матрица..."
        value={searchQuery}
        onChange={handleSearchChange}
        onKeyDown={handleSearchKeyDown}
        className="pl-9 pr-14 py-1.5 bg-black/60 border border-rao-grey/20 rounded-lg text-xs text-cool-gray-1 placeholder-cool-gray-4 focus:outline-none focus:border-brand-cyan w-80 font-mono"
      />

      <div className="absolute right-2 top-1.5 flex items-center gap-1">
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="p-0.5 text-rao-grey hover:text-white"
            title="Очистить поиск"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setSyntaxHelpOpen((prev) => !prev);
            setMentionOpen(false);
          }}
          title="Фильтры по столбцам (src:, dst:, tcp:, udp:, role:)"
          className={`p-0.5 rounded transition ${
            syntaxHelpOpen ? 'text-brand-cyan bg-brand-cyan/15' : 'text-rao-grey hover:text-white'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Меню быстрых префиксов столбцов */}
      {syntaxHelpOpen && (
        <div
          ref={syntaxMenuRef}
          className="absolute right-0 top-full mt-1.5 w-80 bg-cool-gray-10 border border-rao-grey/30 rounded-lg shadow-2xl z-50 p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] text-rao-grey border-b border-rao-grey/20 pb-1.5">
            <span className="font-medium text-white">Фильтр по столбцам</span>
            <span className="text-[10px] text-rao-grey font-mono">, = ИЛИ &nbsp;|&nbsp; - = НЕ</span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {SYNTAX_SHORTCUTS.map((item) => (
              <button
                key={item.token}
                type="button"
                onClick={() => insertSyntaxToken(item.token)}
                className="flex flex-col px-2 py-1.5 rounded bg-black/80 hover:bg-rao-blue/40 border border-rao-grey/20 text-left transition"
              >
                <span className="text-[11px] font-mono font-semibold text-brand-cyan">{item.token}</span>
                <span className="text-[10px] text-rao-grey truncate">{item.label}</span>
              </button>
            ))}
          </div>

          {availableColumns.length > 0 && (
            <div className="pt-1 border-t border-rao-grey/20 space-y-1">
              <div className="text-[10px] text-rao-grey">Столбцы таблицы:</div>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {availableColumns.map((col) => {
                  const shortHeader = col.headerTitle.split(/[\s(]/)[0];
                  const prefix = `${shortHeader}:`;
                  return (
                    <button
                      key={col.headerTitle}
                      type="button"
                      onClick={() => insertSyntaxToken(prefix)}
                      className="px-2 py-0.5 rounded bg-black/80 hover:bg-rao-blue/40 border border-rao-grey/20 text-[10px] text-cool-gray-1 truncate max-w-full transition"
                      title={`Искать в столбце «${col.headerTitle}»`}
                    >
                      {col.headerTitle}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Меню выбора @матрицы */}
      {mentionOpen && (
        <div
          ref={mentionMenuRef}
          className="absolute left-0 top-full mt-1.5 w-72 bg-cool-gray-10 border border-rao-grey/30 rounded-lg shadow-2xl z-50 overflow-hidden"
        >
          <div className="px-3 py-1.5 bg-black/80 border-b border-rao-grey/20 flex items-center justify-between text-[11px] text-rao-grey">
            <span className="flex items-center gap-1 font-medium text-white">
              <AtSign className="w-3 h-3 text-brand-cyan" />
              Выберите матрицу
            </span>
            <span className="text-[10px] text-cool-gray-4">↑↓ Enter</span>
          </div>

          {filteredMentions.length > 0 ? (
            <div className="max-h-56 overflow-y-auto p-1">
              {filteredMentions.map((sys, idx) => {
                const isActive = idx === selectedIndex;
                const rulesCount = sys.rowCount ?? sys.sheets.reduce((acc, s) => acc + s.rows.length, 0);
                return (
                  <button
                    key={sys.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => insertMention(sys)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-xs text-left transition ${
                      isActive
                        ? 'bg-rao-blue text-white border border-brand-cyan/50'
                        : 'text-cool-gray-1 hover:bg-rao-blue/30'
                    }`}
                  >
                    <div className="truncate pr-2">
                      <span className="font-mono font-medium">@{formatMatrixTag(sys.name)}</span>
                      <span
                        className={`block text-[10px] truncate ${
                          isActive ? 'text-brand-sky' : 'text-rao-grey'
                        }`}
                      >
                        {sys.name}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                        isActive ? 'bg-rao-blue/80 text-white' : 'bg-black/60 text-rao-grey'
                      }`}
                    >
                      {rulesCount} пр.
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-3 text-center text-xs text-rao-grey">Матрица не найдена</div>
          )}
        </div>
      )}
    </div>
  );
}
