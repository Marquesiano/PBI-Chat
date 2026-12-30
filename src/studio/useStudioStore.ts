import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SEED_BLUEPRINTS } from './mockData';
import { getDatasetById } from './analytics';
import type {
  ActiveFilterMap,
  AuthorPersona,
  DevStatus,
  ReportBlueprint,
  ReportPage,
  ReportTemplate,
  StudioMode,
  VisualItem,
  VisualType,
} from './types';

const STORAGE_KEY = 'traco_bi_blueprints_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function nowLabel(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} · ${hh}:${min}`;
}

function loadInitialBlueprints(): ReportBlueprint[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_BLUEPRINTS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as ReportBlueprint[];
  } catch {
    // Fallback para seed
  }
  return SEED_BLUEPRINTS;
}

export function useStudioStore() {
  const [blueprints, setBlueprints] = useState<ReportBlueprint[]>(loadInitialBlueprints);
  const [activeBlueprintId, setActiveBlueprintId] = useState<string>(
    () => loadInitialBlueprints()[0]?.id || SEED_BLUEPRINTS[0].id
  );
  const [activePageId, setActivePageId] = useState<string>(
    () => loadInitialBlueprints()[0]?.pages[0]?.id || SEED_BLUEPRINTS[0].pages[0].id
  );
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);
  const [mode, setMode] = useState<StudioMode>('design');
  const [authorPersona, setAuthorPersona] = useState<AuthorPersona>('solicitante');
  const [activeFilters, setActiveFilters] = useState<ActiveFilterMap>({});

  // Histórico undo/redo para o blueprint ativo
  const undoStackRef = useRef<ReportBlueprint[][]>([]);
  const redoStackRef = useRef<ReportBlueprint[][]>([]);
  const [, setHistoryTick] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(blueprints));
    } catch {
      // Ignore quota errors
    }
  }, [blueprints]);

  const activeBlueprint = useMemo(
    () => blueprints.find((b) => b.id === activeBlueprintId) || blueprints[0],
    [blueprints, activeBlueprintId]
  );

  const activePage = useMemo(
    () =>
      activeBlueprint?.pages.find((p) => p.id === activePageId) ||
      activeBlueprint?.pages[0],
    [activeBlueprint, activePageId]
  );

  const selectedVisual = useMemo(
    () => activePage?.visuals.find((v) => v.id === selectedVisualId) || null,
    [activePage, selectedVisualId]
  );

  const commitBlueprints = useCallback(
    (updater: (prev: ReportBlueprint[]) => ReportBlueprint[], pushHistory = true) => {
      setBlueprints((prev) => {
        if (pushHistory) {
          undoStackRef.current = [...undoStackRef.current.slice(-24), prev];
          redoStackRef.current = [];
          setHistoryTick((t) => t + 1);
        }
        return updater(prev);
      });
    },
    []
  );

  const canUndo = undoStackRef.current.length > 0;
  const canRedo = redoStackRef.current.length > 0;

  const undo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    setBlueprints((curr) => {
      redoStackRef.current = [...redoStackRef.current.slice(-24), curr];
      return previous;
    });
    setHistoryTick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    redoStackRef.current = stack.slice(0, -1);
    setBlueprints((curr) => {
      undoStackRef.current = [...undoStackRef.current.slice(-24), curr];
      return next;
    });
    setHistoryTick((t) => t + 1);
  }, []);

  const openBlueprint = useCallback(
    (id: string) => {
      const bp = blueprints.find((b) => b.id === id);
      if (!bp) return;
      setActiveBlueprintId(bp.id);
      setActivePageId(bp.pages[0]?.id || '');
      setSelectedVisualId(null);
      setActiveFilters({});
    },
    [blueprints]
  );

  const selectPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
    setSelectedVisualId(null);
  }, []);

  const updateBlueprint = useCallback(
    (patch: Partial<ReportBlueprint>) => {
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? { ...bp, ...patch, updatedAt: nowLabel() }
            : bp
        )
      );
    },
    [activeBlueprintId, commitBlueprints]
  );

  const updateBlueprintById = useCallback(
    (id: string, patch: Partial<ReportBlueprint>) => {
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === id ? { ...bp, ...patch, updatedAt: nowLabel() } : bp
        )
      );
    },
    [commitBlueprints]
  );

  const addPage = useCallback(
    (name?: string) => {
      const newPage: ReportPage = {
        id: uid('page'),
        name: name?.trim() || `Nova Página ${activeBlueprint.pages.length + 1}`,
        description: 'Página adicionada ao blueprint para novos indicadores e recortes.',
        visuals: [],
      };
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? { ...bp, pages: [...bp.pages, newPage], updatedAt: nowLabel() }
            : bp
        )
      );
      setActivePageId(newPage.id);
      setSelectedVisualId(null);
    },
    [activeBlueprint.pages.length, activeBlueprintId, commitBlueprints]
  );

  const renamePage = useCallback(
    (pageId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) => (p.id === pageId ? { ...p, name: trimmed } : p)),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
    },
    [activeBlueprintId, commitBlueprints]
  );

  const deletePage = useCallback(
    (pageId: string) => {
      if (activeBlueprint.pages.length <= 1) return;
      const remaining = activeBlueprint.pages.filter((p) => p.id !== pageId);
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? { ...bp, pages: bp.pages.filter((p) => p.id !== pageId), updatedAt: nowLabel() }
            : bp
        )
      );
      if (activePageId === pageId) {
        setActivePageId(remaining[0]?.id || '');
        setSelectedVisualId(null);
      }
    },
    [activeBlueprint.pages, activeBlueprintId, activePageId, commitBlueprints]
  );

  const addVisual = useCallback(
    (type: VisualType, overrides?: Partial<VisualItem>) => {
      if (!activeBlueprint || !activePage) return;
      const dataset = getDatasetById(activeBlueprint.datasetId);
      const firstDate = dataset.fields.find((f) => f.role === 'date');
      const firstDim = dataset.fields.find((f) => f.role === 'dimension');
      const firstMetric = dataset.fields.find((f) => f.role === 'metric');
      const secondMetric = dataset.fields.filter((f) => f.role === 'metric')[1];

      const defaultSpan: Record<VisualType, { col: VisualItem['colSpan']; row: VisualItem['rowSpan']; title: string }> = {
        kpi: { col: 3, row: 1, title: firstMetric ? firstMetric.label : 'Novo KPI' },
        slicer: { col: 4, row: 1, title: firstDim ? firstDim.label : 'Filtro' },
        bar: { col: 6, row: 2, title: `${firstMetric?.label ?? 'Métrica'} por ${firstDim?.label ?? 'Categoria'}` },
        column: { col: 6, row: 2, title: `${firstMetric?.label ?? 'Métrica'} por ${firstDim?.label ?? 'Categoria'}` },
        line: { col: 6, row: 2, title: `Tendência de ${firstMetric?.label ?? 'Indicador'}` },
        area: { col: 8, row: 2, title: `Evolução de ${firstMetric?.label ?? 'Indicador'}` },
        donut: { col: 4, row: 2, title: `Distribuição por ${firstDim?.label ?? 'Categoria'}` },
        funnel: { col: 6, row: 2, title: `Funil por ${firstDim?.label ?? 'Status'}` },
        table: { col: 12, row: 3, title: 'Detalhamento Analítico' },
      };

      const cfg = defaultSpan[type];
      const newVisual: VisualItem = {
        id: uid('vis'),
        type,
        title: cfg.title,
        subtitle: type === 'kpi' ? 'Indicador consolidado' : undefined,
        colSpan: cfg.col,
        rowSpan: cfg.row,
        datasetId: dataset.id,
        dimensionField:
          type === 'line' || type === 'area'
            ? firstDate?.id || firstDim?.id
            : type === 'kpi' || type === 'slicer' || type === 'table'
            ? undefined
            : firstDim?.id,
        metricField: type === 'slicer' || type === 'table' ? undefined : firstMetric?.id,
        secondaryMetricField: type === 'area' ? secondMetric?.id : undefined,
        filterField: type === 'slicer' ? firstDim?.id || firstDate?.id : undefined,
        tableColumns:
          type === 'table' ? dataset.fields.slice(0, 6).map((f) => f.id) : undefined,
        aggregation: firstMetric?.dataType === 'percent' ? 'avg' : 'sum',
        showLabels: type !== 'area',
        showGrid: type === 'bar' || type === 'column' || type === 'line' || type === 'area',
        maxItems: type === 'table' ? 10 : 6,
        sortBy: type === 'line' || type === 'area' ? 'label_asc' : 'value_desc',
        businessRule: 'Descreva aqui a regra de negócio, filtros fixos e exceções para o time de BI.',
        devStatus: 'pendente',
        comments: [],
        ...overrides,
      };

      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) =>
                  p.id === activePage.id
                    ? { ...p, visuals: [...p.visuals, newVisual] }
                    : p
                ),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
      setSelectedVisualId(newVisual.id);
    },
    [activeBlueprint, activeBlueprintId, activePage, commitBlueprints]
  );

  const updateVisual = useCallback(
    (visualId: string, patch: Partial<VisualItem>) => {
      if (!activePage) return;
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) =>
                  p.id === activePage.id
                    ? {
                        ...p,
                        visuals: p.visuals.map((v) =>
                          v.id === visualId ? { ...v, ...patch } : v
                        ),
                      }
                    : p
                ),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
    },
    [activeBlueprintId, activePage, commitBlueprints]
  );

  const deleteVisual = useCallback(
    (visualId: string) => {
      if (!activePage) return;
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) =>
                  p.id === activePage.id
                    ? { ...p, visuals: p.visuals.filter((v) => v.id !== visualId) }
                    : p
                ),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
      if (selectedVisualId === visualId) setSelectedVisualId(null);
    },
    [activeBlueprintId, activePage, commitBlueprints, selectedVisualId]
  );

  const duplicateVisual = useCallback(
    (visualId: string) => {
      if (!activePage) return;
      const source = activePage.visuals.find((v) => v.id === visualId);
      if (!source) return;
      const copy: VisualItem = {
        ...source,
        id: uid('vis'),
        title: `${source.title} (Cópia)`,
        devStatus: 'pendente',
        comments: [],
      };
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) => {
                  if (p.id !== activePage.id) return p;
                  const idx = p.visuals.findIndex((v) => v.id === visualId);
                  const next = [...p.visuals];
                  next.splice(idx + 1, 0, copy);
                  return { ...p, visuals: next };
                }),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
      setSelectedVisualId(copy.id);
    },
    [activeBlueprintId, activePage, commitBlueprints]
  );

  const moveVisual = useCallback(
    (fromId: string, toId: string) => {
      if (!activePage || fromId === toId) return;
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) => {
                  if (p.id !== activePage.id) return p;
                  const list = [...p.visuals];
                  const fromIdx = list.findIndex((v) => v.id === fromId);
                  const toIdx = list.findIndex((v) => v.id === toId);
                  if (fromIdx < 0 || toIdx < 0) return p;
                  const [item] = list.splice(fromIdx, 1);
                  list.splice(toIdx, 0, item);
                  return { ...p, visuals: list };
                }),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
    },
    [activeBlueprintId, activePage, commitBlueprints]
  );

  const addComment = useCallback(
    (visualId: string, text: string, role: AuthorPersona) => {
      const trimmed = text.trim();
      if (!trimmed || !activeBlueprint || !activePage) return;
      const author = role === 'dev' ? activeBlueprint.developer : activeBlueprint.requester;
      const comment = {
        id: uid('cmt'),
        author,
        role,
        text: trimmed,
        createdAt: nowLabel(),
      };
      commitBlueprints((prev) =>
        prev.map((bp) =>
          bp.id === activeBlueprintId
            ? {
                ...bp,
                pages: bp.pages.map((p) =>
                  p.id === activePage.id
                    ? {
                        ...p,
                        visuals: p.visuals.map((v) =>
                          v.id === visualId
                            ? { ...v, comments: [...v.comments, comment] }
                            : v
                        ),
                      }
                    : p
                ),
                updatedAt: nowLabel(),
              }
            : bp
        )
      );
    },
    [activeBlueprint, activeBlueprintId, activePage, commitBlueprints]
  );

  const setVisualDevStatus = useCallback(
    (visualId: string, devStatus: DevStatus) => {
      updateVisual(visualId, { devStatus });
    },
    [updateVisual]
  );

  const toggleFilterValue = useCallback((fieldId: string, value: string) => {
    setActiveFilters((prev) => {
      if (!value || value === '__ALL__' || prev[fieldId] === value) {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      }
      return { ...prev, [fieldId]: value };
    });
  }, []);

  const clearFilters = useCallback(() => setActiveFilters({}), []);

  const createBlueprint = useCallback(
    (input: {
      title: string;
      area: string;
      requester: string;
      requesterRole: string;
      developer: string;
      priority: ReportBlueprint['priority'];
      dueDate: string;
      objective: string;
      datasetId: string;
      theme: ReportBlueprint['theme'];
      template?: ReportTemplate;
    }) => {
      const nextNum = 25 + blueprints.length;
      const pages: ReportPage[] = input.template
        ? input.template.buildPages().map((p) => ({
            ...p,
            id: uid('page'),
            visuals: p.visuals.map((v) => ({
              ...v,
              id: uid('vis'),
              datasetId: input.template!.datasetId,
              devStatus: 'pendente',
              comments: [],
            })),
          }))
        : [
            {
              id: uid('page'),
              name: 'Visão Geral',
              description: 'Primeira página do novo relatório.',
              visuals: [],
            },
          ];

      const newBp: ReportBlueprint = {
        id: uid('bp'),
        code: `REQ-2026-0${nextNum}`,
        title: input.title.trim(),
        area: input.area.trim() || 'Negócios',
        requester: input.requester.trim() || 'Solicitante',
        requesterRole: input.requesterRole.trim() || 'Analista de Negócios',
        developer: input.developer.trim() || 'Maria Silva',
        priority: input.priority,
        status: 'Rascunho',
        dueDate: input.dueDate || '2027-02-15',
        objective: input.objective.trim() || 'Novo relatório executivo desenhado pela área de negócio.',
        datasetId: input.template ? input.template.datasetId : input.datasetId,
        theme: input.template ? input.template.theme : input.theme,
        updatedAt: nowLabel(),
        pages,
      };

      commitBlueprints((prev) => [newBp, ...prev]);
      setActiveBlueprintId(newBp.id);
      setActivePageId(newBp.pages[0]?.id || '');
      setSelectedVisualId(null);
      setActiveFilters({});
      setMode('design');
      return newBp;
    },
    [blueprints.length, commitBlueprints]
  );

  const duplicateBlueprint = useCallback(
    (id: string) => {
      const source = blueprints.find((b) => b.id === id);
      if (!source) return;
      const copy: ReportBlueprint = {
        ...source,
        id: uid('bp'),
        code: `REQ-2026-0${25 + blueprints.length}`,
        title: `${source.title} (Cópia)`,
        status: 'Rascunho',
        updatedAt: nowLabel(),
        pages: source.pages.map((p) => ({
          ...p,
          id: uid('page'),
          visuals: p.visuals.map((v) => ({ ...v, id: uid('vis'), comments: [] })),
        })),
      };
      commitBlueprints((prev) => [copy, ...prev]);
      return copy;
    },
    [blueprints, commitBlueprints]
  );

  const deleteBlueprint = useCallback(
    (id: string) => {
      if (blueprints.length <= 1) return;
      const remaining = blueprints.filter((b) => b.id !== id);
      commitBlueprints((prev) => prev.filter((b) => b.id !== id));
      if (activeBlueprintId === id && remaining[0]) {
        setActiveBlueprintId(remaining[0].id);
        setActivePageId(remaining[0].pages[0]?.id || '');
        setSelectedVisualId(null);
        setActiveFilters({});
      }
    },
    [activeBlueprintId, blueprints, commitBlueprints]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setBlueprints(SEED_BLUEPRINTS);
    setActiveBlueprintId(SEED_BLUEPRINTS[0].id);
    setActivePageId(SEED_BLUEPRINTS[0].pages[0].id);
    setSelectedVisualId(null);
    setActiveFilters({});
  }, []);

  return {
    blueprints,
    activeBlueprint,
    activePage,
    selectedVisual,
    selectedVisualId,
    setSelectedVisualId,
    mode,
    setMode,
    authorPersona,
    setAuthorPersona,
    activeFilters,
    toggleFilterValue,
    clearFilters,
    canUndo,
    canRedo,
    undo,
    redo,
    openBlueprint,
    selectPage,
    updateBlueprint,
    updateBlueprintById,
    addPage,
    renamePage,
    deletePage,
    addVisual,
    updateVisual,
    deleteVisual,
    duplicateVisual,
    moveVisual,
    addComment,
    setVisualDevStatus,
    createBlueprint,
    duplicateBlueprint,
    deleteBlueprint,
    resetDemoData,
  };
}
