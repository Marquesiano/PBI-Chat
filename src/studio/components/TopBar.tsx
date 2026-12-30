import React from 'react';
import { Moon, Plus, Sun } from 'lucide-react';
import type { AppView } from '../types';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onNewRequest: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  requestsCount: number;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'studio', label: 'Estúdio' },
  { id: 'requests', label: 'Pedidos' },
  { id: 'spec', label: 'Especificação' },
  { id: 'templates', label: 'Templates' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onChangeView,
  onNewRequest,
  darkMode,
  onToggleDark,
  requestsCount,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-6 px-5">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('studio')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-left transition-opacity hover:opacity-85"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0F2B5B] text-white dark:bg-blue-600">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <rect x="2" y="9" width="3" height="5" rx="0.6" fill="currentColor" opacity="0.65" />
              <rect x="6.5" y="5" width="3" height="9" rx="0.6" fill="currentColor" opacity="0.85" />
              <rect x="11" y="2" width="3" height="12" rx="0.6" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Traço <span className="text-[#0F2B5B] dark:text-blue-400">BI</span>
          </span>
        </button>

        {/* Zone 2: Single-line navigation links */}
        <nav className="flex items-center gap-1" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`relative shrink-0 whitespace-nowrap rounded-md px-3.5 py-2 text-[13.5px] font-medium transition-colors ${
                  active
                    ? 'text-[#0F2B5B] dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {item.label}
                  {item.id === 'requests' && (
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                      {requestsCount}
                    </span>
                  )}
                </span>
                {active && (
                  <span className="absolute right-3 bottom-0 left-3 h-[2px] rounded-full bg-[#0F2B5B] dark:bg-blue-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme toggle + Primary Action */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onNewRequest}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#0F2B5B] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-[#173d7c] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo pedido
          </button>
        </div>
      </div>
    </header>
  );
};
