import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart2,
  BarChart3,
  Check,
  Code2,
  Copy,
  Database,
  Eye,
  FileCode2,
  Filter,
  GripVertical,
  Hash,
  Layers,
  LineChart as LineChartIcon,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart as PieChartIcon,
  Plus,
  Redo2,
  Send,
  Sparkles,
  Table2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  ActiveFilterMap,
  AuthorPersona,
  DevStatus,
  FieldDef,
  ReportBlueprint,
  ReportPage,
  ReportTheme,
  StudioMode,
  VisualItem,
  VisualType,
} from '../types';
import {
  AGGREGATION_LABELS,
  DEV_STATUS_META,
  VISUAL_TYPE_LABELS,
  computeBlueprintProgress,
  generateDaxFormula,
  getDatasetById,
  getFieldDef,
  suggestVisualType,
} from '../analytics';
import { THEME_PALETTES } from '../mockData';
import { VisualChart } from './VisualChart';

interface StudioViewProps {
  blueprint: ReportBlueprint;
  page: ReportPage;
  selectedVisual: VisualItem | null;
  selectedVisualId: string | null;
  onSelectVisual: (id: string | null) => void;
  mode: StudioMode;
  onChangeMode: (mode: StudioMode) => void;
  authorPersona: AuthorPersona;
  onChangeAuthorPersona: (persona: AuthorPersona) => void;
  activeFilters: ActiveFilterMap;
  onToggleFilter: (fieldId: string, value: string) => void;
  onClearFilters: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onUpdateBlueprint: (patch: Partial<ReportBlueprint>) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDeletePage: (pageId: string) => void;
  onAddVisual: (type: VisualType, overrides?: Partial<VisualItem>) => void;
  onUpdateVisual: (visualId: string, patch: Partial<VisualItem>) => void;
  onDeleteVisual: (visualId: string) => void;
  onDuplicateVisual: (visualId: string) => void;
  onMoveVisual: (fromId: string, toId: string) => void;
  onAddComment: (visualId: string, text: string, role: AuthorPersona) => void;
  onSetVisualDevStatus: (visualId: string, status: DevStatus) => void;
  onOpenSpec: () => void;
  darkMode: boolean;
}

const VISUAL_PALETTE: Array<{
  type: VisualType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'kpi', label: 'Cartão KPI', desc: 'Valor principal e meta', icon: Hash },
  { type: 'bar', label: 'Barras', desc: 'Ranking horizontal', icon: BarChart2 },
  { type: 'column', label: 'Colunas', desc: 'Comparação vertical', icon: BarChart3 },
  { type: 'line', label: 'Linha', desc: 'Tendência temporal', icon: LineChartIcon },
  { type: 'area', label: 'Área', desc: 'Evolução comparativa', icon: Activity },
  { type: 'donut', label: 'Rosca', desc: 'Participação relativa', icon: PieChartIcon },
  { type: 'funnel', label: 'Funil', desc: 'Etapas e conversão', icon: Layers },
  { type: 'table', label: 'Tabela', desc: 'Base detalhada', icon: Table2 },
  { type: 'slicer', label: 'Filtro', desc: 'Segmentação interativa', icon: Filter },
];

const COL_SPAN_CLASS: Record<VisualItem['colSpan'], string> = {
  3: 'col-span-12 sm:col-span-6 lg:col-span-3',
  4: 'col-span-12 sm:col-span-6 lg:col-span-4',
  6: 'col-span-12 lg:col-span-6',
  8: 'col-span-12 lg:col-span-8',
  12: 'col-span-12',
};

const ROW_HEIGHT_CLASS: Record<VisualItem['rowSpan'], string> = {
  1: 'min-h-[126px]',
  2: 'min-h-[268px]',
  3: 'min-h-[380px]',
};

export const StudioView: React.FC<StudioViewProps> = ({
  blueprint,
  page,
  selectedVisual,
  selectedVisualId,
  onSelectVisual,
  mode,
  onChangeMode,
  authorPersona,
  onChangeAuthorPersona,
  activeFilters,
  onToggleFilter,
  onClearFilters,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onUpdateBlueprint,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDeletePage,
  onAddVisual,
  onUpdateVisual,
  onDeleteVisual,
  onDuplicateVisual,
  onMoveVisual,
  onAddComment,
  onSetVisualDevStatus,
  onOpenSpec,
  darkMode,
}) => {
  const [leftTab, setLeftTab] = useState<'visuals' | 'fields'>('visuals');
  const [leftOpen, setLeftOpen] = useState(true);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [editingPageName, setEditingPageName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [copiedDax, setCopiedDax] = useState(false);

  const dataset = useMemo(() => getDatasetById(blueprint.datasetId), [blueprint.datasetId]);
  const progress = useMemo(() => computeBlueprintProgress(blueprint), [blueprint]);

  const activeFilterEntries = Object.entries(activeFilters);

  const groupedFields = useMemo(() => {
    const dates = dataset.fields.filter((f) => f.role === 'date');
    const dims = dataset.fields.filter((f) => f.role === 'dimension');
    const metrics = dataset.fields.filter((f) => f.role === 'metric');
    return { dates, dims, metrics };
  }, [dataset.fields]);

  const suggestion = useMemo(() => {
    if (!selectedVisual || selectedVisual.type === 'slicer' || selectedVisual.type === 'table') {
      return null;
    }
    const res = suggestVisualType(
      dataset,
      selectedVisual.dimensionField,
      selectedVisual.metricField
    );
    return res.type !== selectedVisual.type ? res : null;
  }, [dataset, selectedVisual]);

  const handleFieldClick = (field: FieldDef) => {
    if (mode !== 'design') return;
    if (selectedVisual) {
      if (selectedVisual.type === 'slicer') {
        if (field.role !== 'metric') {
          onUpdateVisual(selectedVisual.id, {
            filterField: field.id,
            title: field.label,
          });
        }
        return;
      }
      if (selectedVisual.type === 'table') {
        const cols = selectedVisual.tableColumns || [];
        const nextCols = cols.includes(field.id)
          ? cols.filter((c) => c !== field.id)
          : [...cols, field.id];
        onUpdateVisual(selectedVisual.id, { tableColumns: nextCols });
        return;
      }
      if (field.role === 'metric') {
        onUpdateVisual(selectedVisual.id, {
          metricField: field.id,
          aggregation: field.dataType === 'percent' ? 'avg' : 'sum',
        });
      } else {
        onUpdateVisual(selectedVisual.id, { dimensionField: field.id });
      }
      return;
    }

    // Sem visual selecionado: cria automaticamente um visual inteligente com o campo!
    if (field.role === 'metric') {
      onAddVisual('kpi', {
        title: field.label,
        subtitle: 'Indicador rápido',
        metricField: field.id,
        aggregation: field.dataType === 'percent' ? 'avg' : 'sum',
      });
    } else if (field.role === 'date') {
      const m = dataset.fields.find((f) => f.role === 'metric');
      onAddVisual('area', {
        title: `${m?.label || 'Evolução'} por ${field.label}`,
        dimensionField: field.id,
        metricField: m?.id,
      });
    } else {
      const m = dataset.fields.find((f) => f.role === 'metric');
      onAddVisual('bar', {
        title: `${m?.label || 'Análise'} por ${field.label}`,
        dimensionField: field.id,
        metricField: m?.id,
      });
    }
  };

  const handleCopyDax = (dax: string) => {
    navigator.clipboard?.writeText(dax);
    setCopiedDax(true);
    setTimeout(() => setCopiedDax(false), 1800);
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVisual || !commentText.trim()) return;
    onAddComment(selectedVisual.id, commentText, authorPersona);
    setCommentText('');
  };

  const startRenamePage = (p: ReportPage) => {
    setEditingPageId(p.id);
    setEditingPageName(p.name);
  };

  const finishRenamePage = () => {
    if (editingPageId && editingPageName.trim()) {
      onRenamePage(editingPageId, editingPageName);
    }
    setEditingPageId(null);
  };

  const isPreview = mode === 'preview';
  const isDev = mode === 'dev';

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Compact Workspace Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-3">
          {!isPreview && (
            <button
              type="button"
              onClick={() => setLeftOpen((o) => !o)}
              aria-label={leftOpen ? 'Recolher painel esquerdo' : 'Abrir painel esquerdo'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={blueprint.title}
                onChange={(e) => onUpdateBlueprint({ title: e.target.value })}
                disabled={isPreview}
                aria-label="Título do relatório"
                className="min-w-[200px] max-w-[440px] truncate rounded bg-transparent px-1 -ml-1 font-display text-[15px] font-bold text-slate-900 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none disabled:hover:bg-transparent dark:text-slate-100 dark:hover:bg-slate-800 dark:focus:bg-slate-800"
              />
            </div>
            {/* Unboxed metadata line — zero pills */}
            <p className="truncate text-[12px] text-slate-500 dark:text-slate-400">
              <span className="font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                {blueprint.code}
              </span>
              <span className="mx-1.5">·</span>
              <span>
                {blueprint.requester} ({blueprint.area}) → {blueprint.developer} (Dev PBI)
              </span>
              <span className="mx-1.5">·</span>
              <span className="tabular-nums">
                {progress.done}/{progress.total} visuais prontos
              </span>
              {progress.questions > 0 && (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="font-medium text-red-600 tabular-nums dark:text-red-400">
                    {progress.questions} {progress.questions === 1 ? 'dúvida' : 'dúvidas'}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {/* Mode Switcher */}
          <div className="flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {[
              { id: 'design' as const, label: 'Editar Blueprint' },
              { id: 'preview' as const, label: 'Simular PBI', icon: Eye },
              { id: 'dev' as const, label: `Visão Dev`, icon: Code2 },
            ].map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeMode(tab.id)}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 py-1 text-[12px] font-medium transition-all ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.icon && <tab.icon className="h-3.5 w-3.5" />}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {!isPreview && (
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2.5 dark:border-slate-700">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Desfazer"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Refazer"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSpec}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Ver especificação
          </button>
        </div>
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Rail: Visual Palette + Fields */}
        {!isPreview && leftOpen && (
          <aside className="flex w-[248px] shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setLeftTab('visuals')}
                className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-semibold transition-colors ${
                  leftTab === 'visuals'
                    ? 'border-b-2 border-[#0F2B5B] text-[#0F2B5B] dark:border-blue-400 dark:text-blue-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Visuais
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('fields')}
                className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-semibold transition-colors ${
                  leftTab === 'fields'
                    ? 'border-b-2 border-[#0F2B5B] text-[#0F2B5B] dark:border-blue-400 dark:text-blue-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                Dados
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {leftTab === 'visuals' ? (
                <div className="space-y-4">
                  <div>
                    <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Adicionar ao painel
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {VISUAL_PALETTE.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => onAddVisual(item.type)}
                          className="group flex flex-col items-start rounded-md border border-slate-200 bg-slate-50/70 p-2.5 text-left transition-all hover:border-[#0F2B5B] hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/40 dark:hover:border-blue-400 dark:hover:bg-slate-800"
                        >
                          <item.icon className="h-4 w-4 text-slate-600 transition-colors group-hover:text-[#0F2B5B] dark:text-slate-300 dark:group-hover:text-blue-300" />
                          <span className="mt-1.5 text-[12px] font-semibold text-slate-800 dark:text-slate-100">
                            {item.label}
                          </span>
                          <span className="mt-0.5 text-[10.5px] leading-tight text-slate-500 dark:text-slate-400">
                            {item.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Theme picker */}
                  <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
                    <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Paleta do relatório
                    </p>
                    <div className="space-y-1.5">
                      {(Object.keys(THEME_PALETTES) as ReportTheme[]).map((themeKey) => {
                        const tp = THEME_PALETTES[themeKey];
                        const active = blueprint.theme === themeKey;
                        return (
                          <button
                            key={themeKey}
                            type="button"
                            onClick={() => onUpdateBlueprint({ theme: themeKey })}
                            className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                              active
                                ? 'border-[#0F2B5B] bg-slate-50 font-semibold text-slate-900 dark:border-blue-400 dark:bg-slate-800 dark:text-white'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span>{tp.label}</span>
                            <span className="flex gap-1">
                              {tp.colors.slice(0, 3).map((c) => (
                                <span
                                  key={c}
                                  className="h-3 w-3 rounded-[2px]"
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <p className="text-[12px] font-semibold text-slate-800 dark:text-slate-100">
                      {dataset.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                      {dataset.sourceHint}
                    </p>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {selectedVisual
                        ? `Clique em um campo para aplicar em "${selectedVisual.title}".`
                        : 'Clique em um campo para criar um visual inteligente automaticamente.'}
                    </p>
                  </div>

                  {[
                    { title: 'Datas', items: groupedFields.dates, prefix: 'DT' },
                    { title: 'Dimensões', items: groupedFields.dims, prefix: 'ABC' },
                    { title: 'Métricas', items: groupedFields.metrics, prefix: 'Σ' },
                  ].map((group) =>
                    group.items.length > 0 ? (
                      <div key={group.title}>
                        <p className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                          {group.title}
                        </p>
                        <div className="space-y-1">
                          {group.items.map((field) => {
                            const inUse =
                              selectedVisual?.dimensionField === field.id ||
                              selectedVisual?.metricField === field.id ||
                              selectedVisual?.secondaryMetricField === field.id ||
                              selectedVisual?.filterField === field.id ||
                              selectedVisual?.tableColumns?.includes(field.id);
                            return (
                              <button
                                key={field.id}
                                type="button"
                                onClick={() => handleFieldClick(field)}
                                title={field.description}
                                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors ${
                                  inUse
                                    ? 'bg-[#0F2B5B]/10 font-semibold text-[#0F2B5B] dark:bg-blue-500/20 dark:text-blue-300'
                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="truncate">{field.label}</span>
                                <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
                                  {group.prefix}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Center Canvas */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 lg:p-6">
            <div className="mx-auto max-w-[1280px]">
              {/* Report Canvas Header */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-display text-[20px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {page.name}
                  </h1>
                  <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                    {page.description}
                  </p>
                </div>
                {activeFilterEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="text-slate-500 dark:text-slate-400">Filtros ativos:</span>
                    {activeFilterEntries.map(([fieldId, val]) => {
                      const f = getFieldDef(dataset, fieldId);
                      return (
                        <button
                          key={fieldId}
                          type="button"
                          onClick={() => onToggleFilter(fieldId, '__ALL__')}
                          className="inline-flex items-center gap-1 rounded border border-[#0F2B5B]/25 bg-[#0F2B5B]/5 px-2 py-0.5 font-medium text-[#0F2B5B] hover:bg-[#0F2B5B]/10 dark:border-blue-400/30 dark:bg-blue-500/15 dark:text-blue-200"
                        >
                          {f?.label || fieldId}: {val}
                          <X className="h-3 w-3" />
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={onClearFilters}
                      className="text-[12px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-white"
                    >
                      Limpar tudo
                    </button>
                  </div>
                )}
              </div>

              {/* 12-Column Grid */}
              {page.visuals.length === 0 ? (
                <div className="flex min-h-[380px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                  <BarChart3 className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                  <h2 className="mt-3 font-display text-[16px] font-semibold text-slate-800 dark:text-slate-100">
                    Página pronta para receber visuais
                  </h2>
                  <p className="mt-1 max-w-md text-[13px] text-slate-500 dark:text-slate-400">
                    Adicione cartões KPI, gráficos, tabelas ou filtros usando o painel esquerdo para desenhar como o Power BI deve ficar.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onAddVisual('kpi')}
                      className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:border-[#0F2B5B] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      + Cartão KPI
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddVisual('area')}
                      className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:border-[#0F2B5B] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      + Gráfico de Área
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddVisual('table')}
                      className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:border-[#0F2B5B] hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      + Tabela Analítica
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-12 gap-4">
                  {page.visuals.map((visual) => {
                    const isSelected = !isPreview && selectedVisualId === visual.id;
                    const isOver = dragOverId === visual.id && draggedId !== visual.id;
                    const devMeta = DEV_STATUS_META[visual.devStatus];
                    const showDevDot = isDev;

                    return (
                      <section
                        key={visual.id}
                        draggable={mode === 'design'}
                        onDragStart={() => {
                          if (mode === 'design') setDraggedId(visual.id);
                        }}
                        onDragOver={(e) => {
                          if (mode === 'design' && draggedId) {
                            e.preventDefault();
                            setDragOverId(visual.id);
                          }
                        }}
                        onDragLeave={() => setDragOverId((prev) => (prev === visual.id ? null : prev))}
                        onDrop={() => {
                          if (mode === 'design' && draggedId && draggedId !== visual.id) {
                            onMoveVisual(draggedId, visual.id);
                          }
                          setDraggedId(null);
                          setDragOverId(null);
                        }}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverId(null);
                        }}
                        onClick={() => {
                          if (!isPreview) onSelectVisual(visual.id);
                        }}
                        className={`group relative flex flex-col rounded-lg border bg-white p-4 transition-all dark:bg-slate-900 ${
                          COL_SPAN_CLASS[visual.colSpan]
                        } ${ROW_HEIGHT_CLASS[visual.rowSpan]} ${
                          isSelected
                            ? 'border-[#0F2B5B] ring-1 ring-[#0F2B5B]/20 dark:border-blue-400 dark:ring-blue-400/20'
                            : isOver
                            ? 'border-dashed border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                        } ${draggedId === visual.id ? 'opacity-50' : ''} ${
                          !isPreview ? 'cursor-pointer' : ''
                        }`}
                      >
                        {/* Visual Header */}
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            {mode === 'design' && (
                              <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-600" />
                            )}
                            <div className="min-w-0">
                              <h3 className="truncate font-display text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
                                {visual.title}
                              </h3>
                              {visual.subtitle && visual.type !== 'kpi' && (
                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {visual.subtitle}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {showDevDot && (
                              <span className={`flex items-center gap-1 text-[11px] font-medium ${devMeta.colorClass}`}>
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: devMeta.dotColor }}
                                />
                                {devMeta.label}
                                {visual.comments.length > 0 && (
                                  <span className="ml-1 inline-flex items-center gap-0.5 text-slate-500 tabular-nums dark:text-slate-400">
                                    <MessageSquare className="h-3 w-3" />
                                    {visual.comments.length}
                                  </span>
                                )}
                              </span>
                            )}
                            {mode === 'design' && (
                              <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDuplicateVisual(visual.id);
                                  }}
                                  title="Duplicar visual"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteVisual(visual.id);
                                  }}
                                  title="Remover visual"
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Visual Body */}
                        <div className="min-h-0 flex-1">
                          <VisualChart
                            visual={visual}
                            theme={blueprint.theme}
                            activeFilters={activeFilters}
                            onToggleFilter={onToggleFilter}
                            darkMode={darkMode}
                          />
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Power BI-style Page Tabs */}
          <footer className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-0.5 overflow-x-auto">
              {blueprint.pages.map((p) => {
                const active = p.id === page.id;
                const isEditing = editingPageId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`group relative flex items-center border-t-2 transition-colors ${
                      active
                        ? 'border-[#0F2B5B] bg-slate-50 text-slate-900 dark:border-blue-400 dark:bg-slate-800/70 dark:text-white'
                        : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/40 dark:hover:text-slate-200'
                    }`}
                  >
                    {isEditing ? (
                      <input
                        autoFocus
                        value={editingPageName}
                        onChange={(e) => setEditingPageName(e.target.value)}
                        onBlur={finishRenamePage}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') finishRenamePage();
                          if (e.key === 'Escape') setEditingPageId(null);
                        }}
                        className="m-1.5 w-36 rounded border border-[#0F2B5B] bg-white px-2 py-0.5 text-[12.5px] font-medium focus:outline-none dark:border-blue-400 dark:bg-slate-900"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectPage(p.id)}
                        onDoubleClick={() => {
                          if (!isPreview) startRenamePage(p);
                        }}
                        className="px-4 py-2.5 text-[12.5px] font-medium whitespace-nowrap"
                      >
                        {p.name}
                      </button>
                    )}
                    {!isPreview && blueprint.pages.length > 1 && !isEditing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePage(p.id);
                        }}
                        title="Remover página"
                        className="mr-1.5 rounded p-0.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {!isPreview && (
                <button
                  type="button"
                  onClick={onAddPage}
                  className="ml-1 flex h-7 items-center gap-1 rounded px-2.5 text-[12px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Página
                </button>
              )}
            </div>

            <div className="hidden items-center gap-3 text-[11.5px] text-slate-400 sm:flex">
              <span>{page.visuals.length} {page.visuals.length === 1 ? 'visual' : 'visuais'}</span>
              <span>·</span>
              <span>Dados fictícios para simulação</span>
            </div>
          </footer>
        </main>

        {/* Right Inspector Rail */}
        {!isPreview && (
          <aside className="flex w-[310px] shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <span className="font-display text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                {isDev ? 'Revisão Técnica (Dev)' : 'Propriedades do Visual'}
              </span>
              {selectedVisual && (
                <button
                  type="button"
                  onClick={() => onSelectVisual(null)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {!selectedVisual ? (
                <div className="space-y-4 text-[12.5px] text-slate-600 dark:text-slate-400">
                  <p className="leading-relaxed">
                    Clique em qualquer visual do painel para editar título, campos, tipo de gráfico, tamanho, regra de negócio e comentários com o desenvolvedor.
                  </p>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Resumo do pedido
                    </p>
                    <dl className="mt-2.5 space-y-2 text-[12px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Solicitante</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {blueprint.requester}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Desenvolvedor</dt>
                        <dd className="font-medium text-slate-800 dark:text-slate-200">
                          {blueprint.developer}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Fonte</dt>
                        <dd className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {dataset.sourceHint}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Páginas</dt>
                        <dd className="font-mono font-medium text-slate-800 tabular-nums dark:text-slate-200">
                          {blueprint.pages.length}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Progresso dev</dt>
                        <dd className="font-mono font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                          {progress.percent}%
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              ) : isDev ? (
                /* VISÃO DEV (MARIA) */
                <div className="space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Visual selecionado
                    </p>
                    <h3 className="mt-1 font-display text-[14.5px] font-bold text-slate-900 dark:text-slate-100">
                      {selectedVisual.title}
                    </h3>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400">
                      {VISUAL_TYPE_LABELS[selectedVisual.type]} · {selectedVisual.colSpan}/12 colunas
                    </p>
                  </div>

                  {/* Dev Status Selector */}
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Status de desenvolvimento
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(DEV_STATUS_META) as DevStatus[]).map((st) => {
                        const meta = DEV_STATUS_META[st];
                        const active = selectedVisual.devStatus === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onSetVisualDevStatus(selectedVisual.id, st)}
                            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors ${
                              active
                                ? 'border-[#0F2B5B] bg-slate-100 text-slate-900 dark:border-blue-400 dark:bg-slate-800 dark:text-white'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: meta.dotColor }}
                            />
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Regra de negócio */}
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Regra solicitada por {blueprint.requester.split(' ')[0]}
                    </p>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                      {selectedVisual.businessRule || 'Nenhuma regra detalhada ainda.'}
                    </p>
                  </div>

                  {/* Dicionário DAX */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        DAX sugerido
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyDax(generateDaxFormula(selectedVisual, dataset))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F2B5B] hover:underline dark:text-blue-400"
                      >
                        {copiedDax ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedDax ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-slate-700">
                      {generateDaxFormula(selectedVisual, dataset)}
                    </pre>
                  </div>

                  {/* Comentários Thread */}
                  <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        Conversa sobre este visual
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {selectedVisual.comments.length}
                      </span>
                    </div>

                    <div className="mb-3 space-y-2">
                      {selectedVisual.comments.length === 0 ? (
                        <p className="text-[12px] text-slate-400">
                          Sem comentários ainda. Use o campo abaixo para alinhar regras ou dúvidas.
                        </p>
                      ) : (
                        selectedVisual.comments.map((c) => (
                          <div
                            key={c.id}
                            className={`rounded-md border p-2.5 text-[12px] ${
                              c.role === 'dev'
                                ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/30'
                                : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-slate-800 dark:text-slate-100">
                                {c.author}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {c.createdAt}
                              </span>
                            </div>
                            <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                              {c.text}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handlePostComment} className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500">Comentar como:</span>
                        <button
                          type="button"
                          onClick={() => onChangeAuthorPersona('solicitante')}
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            authorPersona === 'solicitante'
                              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                              : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {blueprint.requester.split(' ')[0]}
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeAuthorPersona('dev')}
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            authorPersona === 'dev'
                              ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                              : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {blueprint.developer.split(' ')[0]} (Dev)
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          placeholder="Escreva uma nota ou dúvida..."
                          className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-[12px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          aria-label="Enviar comentário"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0F2B5B] text-white hover:bg-[#173d7c] dark:bg-blue-600"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              ) : (
                /* EDITAR BLUEPRINT */
                <div className="space-y-4">
                  {/* Sugestão Inteligente determinística */}
                  {suggestion && (
                    <div className="rounded-md border border-blue-200 bg-blue-50/60 p-2.5 dark:border-blue-900/50 dark:bg-blue-950/30">
                      <div className="flex items-start gap-2">
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F2B5B] dark:text-blue-400" />
                        <div className="text-[11.5px]">
                          <p className="font-semibold text-[#0F2B5B] dark:text-blue-300">
                            Sugestão: {VISUAL_TYPE_LABELS[suggestion.type]}
                          </p>
                          <p className="mt-0.5 leading-snug text-slate-600 dark:text-slate-400">
                            {suggestion.reason}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateVisual(selectedVisual.id, { type: suggestion.type })
                            }
                            className="mt-1.5 font-semibold text-[#0F2B5B] underline-offset-2 hover:underline dark:text-blue-300"
                          >
                            Aplicar este formato
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Título e Subtítulo */}
                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        Título
                      </label>
                      <input
                        type="text"
                        value={selectedVisual.title}
                        onChange={(e) =>
                          onUpdateVisual(selectedVisual.id, { title: e.target.value })
                        }
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-900 focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        Subtítulo (opcional)
                      </label>
                      <input
                        type="text"
                        value={selectedVisual.subtitle || ''}
                        onChange={(e) =>
                          onUpdateVisual(selectedVisual.id, { subtitle: e.target.value })
                        }
                        placeholder="Ex: Saldo consolidado mensal"
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-900 focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  {/* Tipo de visual */}
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Tipo de visual
                    </label>
                    <select
                      value={selectedVisual.type}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, {
                          type: e.target.value as VisualType,
                        })
                      }
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] text-slate-900 focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {(Object.keys(VISUAL_TYPE_LABELS) as VisualType[]).map((t) => (
                        <option key={t} value={t}>
                          {VISUAL_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Tamanho na grade */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        Largura (12 cols)
                      </label>
                      <div className="flex gap-1">
                        {([3, 4, 6, 8, 12] as VisualItem['colSpan'][]).map((span) => (
                          <button
                            key={span}
                            type="button"
                            onClick={() =>
                              onUpdateVisual(selectedVisual.id, { colSpan: span })
                            }
                            className={`flex-1 rounded border py-1 font-mono text-[11px] transition-colors ${
                              selectedVisual.colSpan === span
                                ? 'border-[#0F2B5B] bg-[#0F2B5B] font-semibold text-white dark:border-blue-500 dark:bg-blue-600'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                            }`}
                          >
                            {span}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        Altura
                      </label>
                      <div className="flex gap-1">
                        {[
                          { v: 1 as const, l: 'P' },
                          { v: 2 as const, l: 'M' },
                          { v: 3 as const, l: 'G' },
                        ].map((h) => (
                          <button
                            key={h.v}
                            type="button"
                            onClick={() =>
                              onUpdateVisual(selectedVisual.id, { rowSpan: h.v })
                            }
                            className={`flex-1 rounded border py-1 text-[11px] font-medium transition-colors ${
                              selectedVisual.rowSpan === h.v
                                ? 'border-[#0F2B5B] bg-[#0F2B5B] text-white dark:border-blue-500 dark:bg-blue-600'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                            }`}
                          >
                            {h.l}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Mapeamento de Campos */}
                  <div className="space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-slate-800">
                    <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Campos de dados
                    </p>

                    {selectedVisual.type === 'slicer' ? (
                      <div>
                        <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                          Campo de filtro
                        </label>
                        <select
                          value={selectedVisual.filterField || ''}
                          onChange={(e) =>
                            onUpdateVisual(selectedVisual.id, {
                              filterField: e.target.value,
                            })
                          }
                          className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          {dataset.fields
                            .filter((f) => f.role !== 'metric')
                            .map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                        </select>
                      </div>
                    ) : selectedVisual.type === 'table' ? (
                      <div className="space-y-1.5">
                        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                          Marque as colunas visíveis na tabela:
                        </p>
                        <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-slate-700">
                          {dataset.fields.map((f) => {
                            const checked = (selectedVisual.tableColumns || []).includes(f.id);
                            return (
                              <label
                                key={f.id}
                                className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12px] hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const curr = selectedVisual.tableColumns || [];
                                    const next = checked
                                      ? curr.filter((c) => c !== f.id)
                                      : [...curr, f.id];
                                    onUpdateVisual(selectedVisual.id, { tableColumns: next });
                                  }}
                                  className="rounded border-slate-300 accent-[#0F2B5B]"
                                />
                                <span className="truncate text-slate-700 dark:text-slate-300">
                                  {f.label}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <>
                        {selectedVisual.type !== 'kpi' && (
                          <div>
                            <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                              Eixo / Dimensão
                            </label>
                            <select
                              value={selectedVisual.dimensionField || ''}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  dimensionField: e.target.value,
                                })
                              }
                              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              {dataset.fields
                                .filter((f) => f.role !== 'metric')
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-2">
                          <div className="col-span-2">
                            <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                              Métrica
                            </label>
                            <select
                              value={selectedVisual.metricField || ''}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  metricField: e.target.value,
                                })
                              }
                              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              {dataset.fields
                                .filter((f) => f.role === 'metric')
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                              Cálculo
                            </label>
                            <select
                              value={selectedVisual.aggregation}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  aggregation: e.target.value as VisualItem['aggregation'],
                                })
                              }
                              className="h-8 w-full rounded-md border border-slate-200 bg-white px-1.5 text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              {(Object.keys(AGGREGATION_LABELS) as VisualItem['aggregation'][]).map(
                                (agg) => (
                                  <option key={agg} value={agg}>
                                    {AGGREGATION_LABELS[agg]}
                                  </option>
                                )
                              )}
                            </select>
                          </div>
                        </div>

                        {(selectedVisual.type === 'column' ||
                          selectedVisual.type === 'line' ||
                          selectedVisual.type === 'area') && (
                          <div>
                            <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                              Métrica comparativa (opcional)
                            </label>
                            <select
                              value={selectedVisual.secondaryMetricField || ''}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  secondaryMetricField: e.target.value || undefined,
                                })
                              }
                              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <option value="">Nenhuma</option>
                              {dataset.fields
                                .filter((f) => f.role === 'metric')
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        {selectedVisual.type === 'kpi' && (
                          <div>
                            <label className="mb-1 block text-[11.5px] text-slate-600 dark:text-slate-400">
                              Meta numérica (opcional)
                            </label>
                            <input
                              type="number"
                              value={selectedVisual.targetValue ?? ''}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  targetValue: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              placeholder="Ex: 85 ou 420000000"
                              className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 font-mono text-[12px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                          </div>
                        )}

                        <div className="flex items-center gap-4 pt-1">
                          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={selectedVisual.showLabels}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, { showLabels: e.target.checked })
                              }
                              className="accent-[#0F2B5B]"
                            />
                            Rótulos
                          </label>
                          <label className="flex cursor-pointer items-center gap-1.5 text-[12px] text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={selectedVisual.showGrid}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, { showGrid: e.target.checked })
                              }
                              className="accent-[#0F2B5B]"
                            />
                            Grade
                          </label>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Regra de negócio */}
                  <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
                    <label className="mb-1 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      Regra de negócio para o Dev
                    </label>
                    <textarea
                      rows={3}
                      value={selectedVisual.businessRule}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, { businessRule: e.target.value })
                      }
                      placeholder="Descreva filtros fixos, exceções, ordenação ou alertas..."
                      className="w-full resize-none rounded-md border border-slate-200 bg-white p-2 text-[12px] leading-relaxed text-slate-800 focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>

                  {/* DAX preview */}
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                        DAX sugerido automaticamente
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyDax(generateDaxFormula(selectedVisual, dataset))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F2B5B] hover:underline dark:text-blue-400"
                      >
                        {copiedDax ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedDax ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-900 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-100 dark:border-slate-700">
                      {generateDaxFormula(selectedVisual, dataset)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
