import type {
  ActiveFilterMap,
  AggregationType,
  DatasetDef,
  DatasetRow,
  FieldDef,
  ReportBlueprint,
  VisualItem,
  VisualType,
} from './types';
import { DATASETS } from './mockData';

export function getDatasetById(datasetId: string): DatasetDef {
  return DATASETS.find((d) => d.id === datasetId) || DATASETS[0];
}

export function getFieldDef(dataset: DatasetDef, fieldId?: string): FieldDef | undefined {
  if (!fieldId) return undefined;
  return dataset.fields.find((f) => f.id === fieldId);
}

export const AGGREGATION_LABELS: Record<AggregationType, string> = {
  sum: 'Soma',
  avg: 'Média',
  count: 'Contagem',
  max: 'Máximo',
  min: 'Mínimo',
};

export const VISUAL_TYPE_LABELS: Record<VisualType, string> = {
  kpi: 'Cartão KPI',
  bar: 'Barras Horizontais',
  column: 'Colunas Verticais',
  line: 'Linha (Tendência)',
  area: 'Área Comparativa',
  donut: 'Rosca',
  funnel: 'Funil',
  table: 'Tabela / Matriz',
  slicer: 'Filtro (Slicer)',
};

export const DEV_STATUS_META: Record<
  VisualItem['devStatus'],
  { label: string; colorClass: string; dotColor: string }
> = {
  pendente: { label: 'Pendente', colorClass: 'text-slate-500', dotColor: '#94A3B8' },
  em_analise: { label: 'Em análise', colorClass: 'text-amber-700 dark:text-amber-400', dotColor: '#D97706' },
  duvida: { label: 'Com dúvida', colorClass: 'text-red-700 dark:text-red-400', dotColor: '#DC2626' },
  em_dev: { label: 'Em dev', colorClass: 'text-blue-700 dark:text-blue-400', dotColor: '#2563EB' },
  pronto: { label: 'Pronto', colorClass: 'text-emerald-700 dark:text-emerald-400', dotColor: '#16A34A' },
};

export function formatValue(
  value: number,
  dataType: FieldDef['dataType'] = 'number',
  compact = false
): string {
  if (!Number.isFinite(value)) return '—';

  if (dataType === 'currency') {
    if (compact) {
      const abs = Math.abs(value);
      const sign = value < 0 ? '-' : '';
      if (abs >= 1_000_000_000) return `${sign}R$ ${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} bi`;
      if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')} mi`;
      if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toFixed(0)} mil`;
    }
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      maximumFractionDigits: compact ? 1 : 0,
    }).format(value);
  }

  if (dataType === 'percent') {
    return `${value.toFixed(1).replace('.', ',')}%`;
  }

  if (compact && Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.', ',')} mi`;
  }
  if (compact && Math.abs(value) >= 10_000) {
    return `${(value / 1_000).toFixed(1).replace('.', ',')} mil`;
  }

  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 1,
  }).format(value);
}

export function filterRows(
  rows: DatasetRow[],
  activeFilters: ActiveFilterMap,
  excludeFieldId?: string
): DatasetRow[] {
  const entries = Object.entries(activeFilters).filter(
    ([field, val]) => field !== excludeFieldId && val && val !== '__ALL__'
  );
  if (entries.length === 0) return rows;
  return rows.filter((row) =>
    entries.every(([field, val]) => String(row[field] ?? '') === val)
  );
}

export function aggregateValues(
  values: number[],
  aggregation: AggregationType
): number {
  if (values.length === 0) return 0;
  switch (aggregation) {
    case 'sum':
      return values.reduce((acc, v) => acc + v, 0);
    case 'avg':
      return values.reduce((acc, v) => acc + v, 0) / values.length;
    case 'count':
      return values.length;
    case 'max':
      return Math.max(...values);
    case 'min':
      return Math.min(...values);
    default:
      return 0;
  }
}

export interface SeriesDatum {
  name: string;
  value: number;
  secondary?: number;
  count: number;
}

export function buildSeriesData(
  rows: DatasetRow[],
  visual: VisualItem
): SeriesDatum[] {
  const dim = visual.dimensionField;
  const metric = visual.metricField;
  const sec = visual.secondaryMetricField;
  if (!dim || !metric) return [];

  const groups = new Map<string, { primary: number[]; secondary: number[]; count: number }>();
  for (const row of rows) {
    const key = String(row[dim] ?? 'N/I');
    const entry = groups.get(key) || { primary: [], secondary: [], count: 0 };
    const v1 = Number(row[metric]);
    if (Number.isFinite(v1)) entry.primary.push(v1);
    if (sec) {
      const v2 = Number(row[sec]);
      if (Number.isFinite(v2)) entry.secondary.push(v2);
    }
    entry.count += 1;
    groups.set(key, entry);
  }

  let data: SeriesDatum[] = Array.from(groups.entries()).map(([name, g]) => ({
    name,
    value: aggregateValues(g.primary, visual.aggregation),
    secondary: sec ? aggregateValues(g.secondary, visual.aggregation) : undefined,
    count: g.count,
  }));

  if (visual.sortBy === 'value_desc') {
    data.sort((a, b) => b.value - a.value);
  } else if (visual.sortBy === 'value_asc') {
    data.sort((a, b) => a.value - b.value);
  } else {
    data.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  if (visual.maxItems > 0 && data.length > visual.maxItems) {
    data = data.slice(0, visual.maxItems);
  }
  return data;
}

export function getDistinctValues(rows: DatasetRow[], fieldId: string): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    const v = row[fieldId];
    if (v !== undefined && v !== null && String(v) !== '') {
      set.add(String(v));
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function suggestVisualType(
  dataset: DatasetDef,
  dimensionField?: string,
  metricField?: string
): { type: VisualType; reason: string } {
  const dim = getFieldDef(dataset, dimensionField);
  const metric = getFieldDef(dataset, metricField);

  if (!dim && metric) {
    return {
      type: 'kpi',
      reason: 'Apenas uma métrica selecionada: cartão KPI destaca o número principal.',
    };
  }
  if (dim && dim.role === 'date' && metric) {
    return {
      type: 'area',
      reason: 'Dimensão temporal + métrica: gráfico de área/linha evidencia tendência.',
    };
  }
  if (dim && metric) {
    const distinctCount = getDistinctValues(dataset.rows, dim.id).length;
    if (distinctCount <= 5 && metric.dataType !== 'percent') {
      return {
        type: 'donut',
        reason: `Poucas categorias (${distinctCount}): rosca facilita leitura de participação.`,
      };
    }
    if (distinctCount > 8) {
      return {
        type: 'bar',
        reason: `Muitas categorias (${distinctCount}): barras horizontais evitam rótulos espremidos.`,
      };
    }
    return {
      type: 'column',
      reason: `Comparação direta entre ${distinctCount} categorias em colunas verticais.`,
    };
  }
  return {
    type: 'table',
    reason: 'Múltiplos atributos sem eixo definido: tabela preserva detalhe completo.',
  };
}

export function generateDaxFormula(visual: VisualItem, dataset: DatasetDef): string {
  if (visual.daxOverride?.trim()) return visual.daxOverride.trim();
  const table = dataset.sourceHint.split('.').pop() || dataset.id;
  const metric = getFieldDef(dataset, visual.metricField);
  const fnMap: Record<AggregationType, string> = {
    sum: 'SUM',
    avg: 'AVERAGE',
    count: 'COUNTROWS',
    max: 'MAX',
    min: 'MIN',
  };
  const fn = fnMap[visual.aggregation];
  const measureName = visual.title.replace(/[^\wÀ-ú ]/g, '').trim() || 'Medida';

  if (visual.type === 'slicer') {
    const field = getFieldDef(dataset, visual.filterField);
    return `-- Segmentação de Dados (Slicer)\n-- Coluna: '${table}'[${field?.columnName ?? 'campo'}]\n-- Comportamento: Sincronizar entre páginas do relatório`;
  }
  if (visual.type === 'table') {
    const cols = (visual.tableColumns || [])
      .map((c) => `'${table}'[${c}]`)
      .join(',\n    ');
    return `-- Tabela Analítica\nSELECTCOLUMNS(\n    '${table}',\n    ${cols || "'Coluna'"}\n)`;
  }
  if (!metric) {
    return `${measureName} =\n    COUNTROWS('${table}')`;
  }
  if (visual.aggregation === 'count') {
    return `${measureName} =\n    COUNTROWS('${table}')`;
  }
  const baseExpr = `${fn}('${table}'[${metric.columnName}])`;
  if (visual.secondaryMetricField) {
    const sec = getFieldDef(dataset, visual.secondaryMetricField);
    if (sec) {
      return `${measureName} =\n    ${baseExpr}\n\n${sec.label} (${AGGREGATION_LABELS[visual.aggregation]}) =\n    ${fn}('${table}'[${sec.columnName}])`;
    }
  }
  return `${measureName} =\n    ${baseExpr}`;
}

export function computeBlueprintProgress(blueprint: ReportBlueprint): {
  total: number;
  done: number;
  inProgress: number;
  questions: number;
  percent: number;
} {
  let total = 0;
  let done = 0;
  let inProgress = 0;
  let questions = 0;
  for (const page of blueprint.pages) {
    for (const v of page.visuals) {
      total += 1;
      if (v.devStatus === 'pronto') done += 1;
      if (v.devStatus === 'em_dev' || v.devStatus === 'em_analise') inProgress += 1;
      if (v.devStatus === 'duvida') questions += 1;
    }
  }
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, inProgress, questions, percent };
}

export function generateMarkdownSpec(blueprint: ReportBlueprint): string {
  const dataset = getDatasetById(blueprint.datasetId);
  const lines: string[] = [];
  lines.push(`# Especificação Power BI — ${blueprint.title}`);
  lines.push('');
  lines.push(`- **Código:** ${blueprint.code}`);
  lines.push(`- **Área:** ${blueprint.area}`);
  lines.push(`- **Solicitante:** ${blueprint.requester} (${blueprint.requesterRole})`);
  lines.push(`- **Desenvolvedor(a):** ${blueprint.developer}`);
  lines.push(`- **Status:** ${blueprint.status} · **Prioridade:** ${blueprint.priority}`);
  lines.push(`- **Prazo desejado:** ${blueprint.dueDate}`);
  lines.push(`- **Fonte de dados sugerida:** \`${dataset.sourceHint}\` (${dataset.name})`);
  lines.push('');
  lines.push(`## Objetivo de Negócio`);
  lines.push(blueprint.objective);
  lines.push('');

  const usedFields = new Set<string>();
  blueprint.pages.forEach((p) => {
    p.visuals.forEach((v) => {
      if (v.dimensionField) usedFields.add(v.dimensionField);
      if (v.metricField) usedFields.add(v.metricField);
      if (v.secondaryMetricField) usedFields.add(v.secondaryMetricField);
      if (v.filterField) usedFields.add(v.filterField);
      v.tableColumns?.forEach((c) => usedFields.add(c));
    });
  });

  lines.push(`## Campos Necessários (${usedFields.size})`);
  lines.push('');
  lines.push('| Campo | Coluna Origem | Tipo | Papel | Descrição |');
  lines.push('|---|---|---|---|---|');
  dataset.fields
    .filter((f) => usedFields.has(f.id))
    .forEach((f) => {
      lines.push(`| ${f.label} | \`${f.columnName}\` | ${f.dataType} | ${f.role} | ${f.description} |`);
    });
  lines.push('');

  blueprint.pages.forEach((page, pIdx) => {
    lines.push(`## Página ${pIdx + 1}: ${page.name}`);
    if (page.description) lines.push(page.description);
    lines.push('');
    page.visuals.forEach((v, vIdx) => {
      lines.push(`### ${pIdx + 1}.${vIdx + 1} ${v.title} (${VISUAL_TYPE_LABELS[v.type]})`);
      lines.push(`- **Layout:** ${v.colSpan}/12 colunas · Altura ${v.rowSpan}`);
      lines.push(`- **Status Dev:** ${DEV_STATUS_META[v.devStatus].label}`);
      if (v.dimensionField) lines.push(`- **Dimensão / Eixo:** \`${v.dimensionField}\``);
      if (v.metricField) lines.push(`- **Métrica:** \`${v.metricField}\` (${AGGREGATION_LABELS[v.aggregation]})`);
      if (v.secondaryMetricField) lines.push(`- **Comparativo:** \`${v.secondaryMetricField}\``);
      if (v.filterField) lines.push(`- **Filtro:** \`${v.filterField}\``);
      if (v.businessRule) lines.push(`- **Regra de negócio:** ${v.businessRule}`);
      lines.push('');
      lines.push('```dax');
      lines.push(generateDaxFormula(v, dataset));
      lines.push('```');
      if (v.comments.length > 0) {
        lines.push('');
        lines.push('**Comentários:**');
        v.comments.forEach((c) => {
          lines.push(`- *${c.author} (${c.createdAt}):* ${c.text}`);
        });
      }
      lines.push('');
    });
  });

  return lines.join('\n');
}
