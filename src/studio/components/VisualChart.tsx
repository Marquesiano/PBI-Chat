import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, ChevronDown, TrendingDown, TrendingUp } from 'lucide-react';
import type { ActiveFilterMap, DatasetRow, ReportTheme, VisualItem } from '../types';
import {
  aggregateValues,
  buildSeriesData,
  filterRows,
  formatValue,
  getDatasetById,
  getDistinctValues,
  getFieldDef,
} from '../analytics';
import { THEME_PALETTES } from '../mockData';

interface VisualChartProps {
  visual: VisualItem;
  theme: ReportTheme;
  activeFilters: ActiveFilterMap;
  onToggleFilter: (fieldId: string, value: string) => void;
  darkMode: boolean;
}

const TOOLTIP_STYLE_LIGHT = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #CBD5E1',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#0F172A',
  boxShadow: '0 4px 12px -4px rgba(15, 23, 42, 0.12)',
};

const TOOLTIP_STYLE_DARK = {
  backgroundColor: '#0F172A',
  border: '1px solid #334155',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#F1F5F9',
  boxShadow: '0 4px 16px -4px rgba(0, 0, 0, 0.45)',
};

export const VisualChart: React.FC<VisualChartProps> = ({
  visual,
  theme,
  activeFilters,
  onToggleFilter,
  darkMode,
}) => {
  const dataset = useMemo(() => getDatasetById(visual.datasetId), [visual.datasetId]);
  const palette = THEME_PALETTES[theme];
  const tooltipStyle = darkMode ? TOOLTIP_STYLE_DARK : TOOLTIP_STYLE_LIGHT;
  const gridColor = darkMode ? '#1E293B' : '#E2E8F0';
  const tickColor = darkMode ? '#94A3B8' : '#64748B';

  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const filteredRows = useMemo(
    () =>
      filterRows(
        dataset.rows,
        activeFilters,
        visual.type === 'slicer' ? visual.filterField : undefined
      ),
    [dataset.rows, activeFilters, visual.type, visual.filterField]
  );

  // Slicer
  if (visual.type === 'slicer') {
    const field = getFieldDef(dataset, visual.filterField);
    const options = field ? getDistinctValues(dataset.rows, field.id) : [];
    const current = field ? activeFilters[field.id] || '__ALL__' : '__ALL__';
    return (
      <div className="flex h-full flex-col justify-center">
        <div className="relative">
          <select
            value={current}
            onChange={(e) => {
              if (!field) return;
              onToggleFilter(field.id, e.target.value);
            }}
            className="h-9 w-full appearance-none rounded-md border border-slate-200 bg-slate-50 pr-9 pl-3 text-[13px] font-medium text-slate-800 transition-colors focus:border-[#0F2B5B] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-blue-400"
          >
            <option value="__ALL__">
              Todos ({options.length})
            </option>
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        </div>
        {current !== '__ALL__' && field && (
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Filtrando por <strong className="text-slate-700 dark:text-slate-200">{current}</strong></span>
            <button
              type="button"
              onClick={() => onToggleFilter(field.id, '__ALL__')}
              className="font-medium text-[#0F2B5B] hover:underline dark:text-blue-400"
            >
              Limpar
            </button>
          </div>
        )}
      </div>
    );
  }

  // KPI Card
  if (visual.type === 'kpi') {
    const metric = getFieldDef(dataset, visual.metricField);
    const values = metric
      ? filteredRows.map((r) => Number(r[metric.id])).filter((n) => Number.isFinite(n))
      : [];
    const currentValue = aggregateValues(values, visual.aggregation);
    const fullValues = metric
      ? dataset.rows.map((r) => Number(r[metric.id])).filter((n) => Number.isFinite(n))
      : [];
    const fullValue = aggregateValues(fullValues, visual.aggregation);
    const hasFilter = Object.keys(activeFilters).length > 0;

    let comparisonText = '';
    let isPositive = true;
    if (visual.targetValue && visual.targetValue > 0) {
      const ratio = ((currentValue - visual.targetValue) / visual.targetValue) * 100;
      isPositive = metric?.id === 'inadimplencia_pct' || metric?.id === 'valor_vencido' ? ratio <= 0 : ratio >= 0;
      comparisonText = `${ratio >= 0 ? '+' : ''}${ratio.toFixed(1).replace('.', ',')}% vs meta`;
    } else if (hasFilter && fullValue !== 0 && visual.aggregation !== 'avg') {
      const share = (currentValue / fullValue) * 100;
      comparisonText = `${share.toFixed(0)}% do total sem filtro`;
      isPositive = true;
    } else {
      comparisonText = `${filteredRows.length} registros analisados`;
      isPositive = true;
    }

    return (
      <div className="flex h-full flex-col justify-between">
        <div className="mt-1">
          <div
            className="font-display text-[28px] leading-tight font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-50"
            title={formatValue(currentValue, metric?.dataType, false)}
          >
            {formatValue(currentValue, metric?.dataType, true)}
          </div>
          {visual.subtitle && (
            <div className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
              {visual.subtitle}
            </div>
          )}
        </div>
        <div className="mt-3 flex items-center gap-1.5 text-[11.5px] font-medium tabular-nums">
          {visual.targetValue ? (
            isPositive ? (
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
            )
          ) : null}
          <span
            className={
              visual.targetValue
                ? isPositive
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
                : 'text-slate-500 dark:text-slate-400'
            }
          >
            {comparisonText}
          </span>
        </div>
      </div>
    );
  }

  // Table
  if (visual.type === 'table') {
    const colIds =
      visual.tableColumns && visual.tableColumns.length > 0
        ? visual.tableColumns
        : dataset.fields.slice(0, 6).map((f) => f.id);
    const cols = colIds
      .map((id) => getFieldDef(dataset, id))
      .filter((f): f is NonNullable<typeof f> => Boolean(f));

    const sorted: DatasetRow[] = [...filteredRows];
    const activeSortCol =
      sortCol ||
      cols.find((c) => c.dataType === 'currency' || c.id === 'valor_vencido')?.id ||
      cols[0]?.id;

    if (activeSortCol) {
      sorted.sort((a, b) => {
        const av = a[activeSortCol];
        const bv = b[activeSortCol];
        const an = Number(av);
        const bn = Number(bv);
        if (Number.isFinite(an) && Number.isFinite(bn)) {
          return sortDir === 'desc' ? bn - an : an - bn;
        }
        return sortDir === 'desc'
          ? String(bv ?? '').localeCompare(String(av ?? ''), 'pt-BR')
          : String(av ?? '').localeCompare(String(bv ?? ''), 'pt-BR');
      });
    }

    const displayRows = sorted.slice(0, Math.max(visual.maxItems || 10, 5));

    return (
      <div className="flex h-full flex-col overflow-hidden">
        <div className="flex-1 overflow-auto rounded-md border border-slate-200 dark:border-slate-700/80">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95">
              <tr>
                {cols.map((col) => {
                  const isNumeric =
                    col.dataType === 'currency' ||
                    col.dataType === 'number' ||
                    col.dataType === 'percent';
                  return (
                    <th
                      key={col.id}
                      onClick={() => {
                        if (sortCol === col.id) {
                          setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                        } else {
                          setSortCol(col.id);
                          setSortDir('desc');
                        }
                      }}
                      className={`cursor-pointer border-b border-slate-200 px-3 py-2 font-semibold whitespace-nowrap text-slate-600 select-none hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:text-white ${
                        isNumeric ? 'text-right' : 'text-left'
                      }`}
                    >
                      <span className={`inline-flex items-center gap-1 ${isNumeric ? 'flex-row-reverse' : ''}`}>
                        {col.label}
                        <ArrowUpDown className="h-3 w-3 opacity-40" />
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayRows.map((row, idx) => (
                <tr
                  key={idx}
                  className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  {cols.map((col) => {
                    const raw = row[col.id];
                    const isNumeric =
                      col.dataType === 'currency' ||
                      col.dataType === 'number' ||
                      col.dataType === 'percent';
                    return (
                      <td
                        key={col.id}
                        className={`px-3 py-2 whitespace-nowrap ${
                          isNumeric
                            ? 'text-right font-mono text-[11.5px] text-slate-800 tabular-nums dark:text-slate-200'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isNumeric
                          ? formatValue(Number(raw), col.dataType, false)
                          : String(raw ?? '—')}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          <span>Exibindo {displayRows.length} de {filteredRows.length} registros</span>
          <span>Clique no cabeçalho para ordenar</span>
        </div>
      </div>
    );
  }

  // Series-based charts
  const seriesData = buildSeriesData(filteredRows, visual);
  const metricField = getFieldDef(dataset, visual.metricField);
  const secMetricField = getFieldDef(dataset, visual.secondaryMetricField);
  const dimField = getFieldDef(dataset, visual.dimensionField);
  const activeDimVal = dimField ? activeFilters[dimField.id] : undefined;

  if (!dimField || !metricField || seriesData.length === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded-md border border-dashed border-slate-200 text-center text-[12px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
        Selecione uma dimensão e uma métrica no painel direito.
      </div>
    );
  }

  // Funnel
  if (visual.type === 'funnel') {
    const maxVal = Math.max(...seriesData.map((d) => d.value), 1);
    return (
      <div className="flex h-full flex-col justify-center gap-2.5 px-1 py-2">
        {seriesData.map((item, idx) => {
          const pct = Math.max((item.value / maxVal) * 100, 12);
          const isSelected = activeDimVal === item.name;
          const color = palette.colors[idx % palette.colors.length];
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => onToggleFilter(dimField.id, item.name)}
              className="group flex w-full items-center gap-3 text-left"
              title="Clique para filtrar a página"
            >
              <div className="w-28 shrink-0 truncate text-[12px] font-medium text-slate-700 dark:text-slate-300">
                {item.name}
              </div>
              <div className="flex flex-1 justify-center">
                <div
                  className={`flex h-8 items-center justify-center rounded-md text-[11.5px] font-semibold text-white tabular-nums transition-all ${
                    isSelected ? 'ring-2 ring-offset-2 ring-[#0F2B5B] dark:ring-blue-400' : 'group-hover:opacity-90'
                  }`}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: color,
                    opacity: activeDimVal && !isSelected ? 0.35 : 1,
                  }}
                >
                  {visual.showLabels ? formatValue(item.value, metricField.dataType, true) : ''}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  // Donut
  if (visual.type === 'donut') {
    const total = seriesData.reduce((acc, d) => acc + d.value, 0);
    return (
      <div className="flex h-full flex-col items-center justify-between gap-2 sm:flex-row">
        <div className="h-full min-h-[160px] w-full flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={seriesData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="54%"
                outerRadius="82%"
                paddingAngle={2}
                onClick={(entry) => {
                  if (entry?.name) onToggleFilter(dimField.id, String(entry.name));
                }}
                className="cursor-pointer outline-none"
              >
                {seriesData.map((entry, index) => {
                  const dimmed = activeDimVal && activeDimVal !== entry.name;
                  return (
                    <Cell
                      key={`cell-${entry.name}`}
                      fill={palette.colors[index % palette.colors.length]}
                      fillOpacity={dimmed ? 0.28 : 1}
                    />
                  );
                })}
              </Pie>
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(val: unknown) => [
                  formatValue(Number(val), metricField.dataType, false),
                  metricField.label,
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-1.5 sm:w-[44%]">
          {seriesData.map((entry, idx) => {
            const pct = total > 0 ? (entry.value / total) * 100 : 0;
            const active = activeDimVal === entry.name;
            return (
              <button
                key={entry.name}
                type="button"
                onClick={() => onToggleFilter(dimField.id, entry.name)}
                className={`flex items-center justify-between gap-2 rounded px-1.5 py-1 text-left text-[11.5px] transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 ${
                  active ? 'bg-slate-100 font-semibold dark:bg-slate-800' : ''
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                    style={{ backgroundColor: palette.colors[idx % palette.colors.length] }}
                  />
                  <span className="truncate text-slate-700 dark:text-slate-300">{entry.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {pct.toFixed(0)}%
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Horizontal Bar
  if (visual.type === 'bar') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={seriesData}
          layout="vertical"
          margin={{ top: 6, right: visual.showLabels ? 56 : 16, left: 6, bottom: 4 }}
        >
          {visual.showGrid && (
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
          )}
          <XAxis
            type="number"
            tick={{ fontSize: 11, fill: tickColor }}
            tickFormatter={(v) => formatValue(Number(v), metricField.dataType, true)}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={108}
            tick={{ fontSize: 11.5, fill: tickColor }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(15,43,91,0.04)' }}
            formatter={(val: unknown) => [
              formatValue(Number(val), metricField.dataType, false),
              metricField.label,
            ]}
          />
          <Bar
            dataKey="value"
            radius={[0, 4, 4, 0]}
            maxBarSize={28}
            className="cursor-pointer"
            onClick={(entry) => {
              if (entry?.name) onToggleFilter(dimField.id, String(entry.name));
            }}
          >
            {seriesData.map((entry) => (
              <Cell
                key={entry.name}
                fill={palette.primary}
                fillOpacity={activeDimVal && activeDimVal !== entry.name ? 0.28 : 1}
              />
            ))}
            {visual.showLabels && (
              <LabelList
                dataKey="value"
                position="right"
                style={{ fontSize: 11, fill: tickColor, fontFamily: 'JetBrains Mono, monospace' }}
                formatter={(v: unknown) => formatValue(Number(v), metricField.dataType, true)}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // Vertical Column
  if (visual.type === 'column') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={seriesData}
          margin={{ top: visual.showLabels ? 20 : 8, right: 12, left: 4, bottom: 4 }}
        >
          {visual.showGrid && (
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
          )}
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11.5, fill: tickColor }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={62}
            tick={{ fontSize: 11, fill: tickColor }}
            tickFormatter={(v) => formatValue(Number(v), metricField.dataType, true)}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(15,43,91,0.04)' }}
            formatter={(val: unknown, name: unknown) => [
              formatValue(
                Number(val),
                name === 'secondary' ? secMetricField?.dataType : metricField.dataType,
                false
              ),
              name === 'secondary' ? secMetricField?.label || 'Comparativo' : metricField.label,
            ]}
          />
          {secMetricField && (
            <Legend
              wrapperStyle={{ fontSize: 11 }}
              formatter={(v) => (v === 'secondary' ? secMetricField.label : metricField.label)}
            />
          )}
          <Bar
            dataKey="value"
            radius={[4, 4, 0, 0]}
            maxBarSize={38}
            className="cursor-pointer"
            onClick={(entry) => {
              if (entry?.name) onToggleFilter(dimField.id, String(entry.name));
            }}
          >
            {seriesData.map((entry) => (
              <Cell
                key={entry.name}
                fill={palette.primary}
                fillOpacity={activeDimVal && activeDimVal !== entry.name ? 0.28 : 1}
              />
            ))}
            {visual.showLabels && !secMetricField && (
              <LabelList
                dataKey="value"
                position="top"
                style={{ fontSize: 10.5, fill: tickColor, fontFamily: 'JetBrains Mono, monospace' }}
                formatter={(v: unknown) => formatValue(Number(v), metricField.dataType, true)}
              />
            )}
          </Bar>
          {secMetricField && (
            <Bar
              dataKey="secondary"
              fill={palette.secondary}
              radius={[4, 4, 0, 0]}
              maxBarSize={38}
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    );
  }

  // Line Chart
  if (visual.type === 'line') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={seriesData} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
          {visual.showGrid && (
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
          )}
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11.5, fill: tickColor }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={58}
            tick={{ fontSize: 11, fill: tickColor }}
            tickFormatter={(v) => formatValue(Number(v), metricField.dataType, true)}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(val: unknown, name: unknown) => [
              formatValue(
                Number(val),
                name === 'secondary' ? secMetricField?.dataType : metricField.dataType,
                false
              ),
              name === 'secondary' ? secMetricField?.label || 'Comparativo' : metricField.label,
            ]}
          />
          {secMetricField && (
            <Legend
              wrapperStyle={{ fontSize: 11 }}
              formatter={(v) => (v === 'secondary' ? secMetricField.label : metricField.label)}
            />
          )}
          <Line
            type="monotone"
            dataKey="value"
            stroke={palette.primary}
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: palette.primary }}
            activeDot={{
              r: 5,
              onClick: (_e, payload) => {
                const name = (payload as { payload?: { name?: string } })?.payload?.name;
                if (name) onToggleFilter(dimField.id, name);
              },
            }}
          />
          {secMetricField && (
            <Line
              type="monotone"
              dataKey="secondary"
              stroke={palette.secondary}
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={{ r: 3, fill: palette.secondary }}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    );
  }

  // Area Chart (default fallback for series)
  const gradId = `areaGrad-${visual.id}`;
  const gradId2 = `areaGrad2-${visual.id}`;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={seriesData} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={palette.primary} stopOpacity={0.26} />
            <stop offset="95%" stopColor={palette.primary} stopOpacity={0.02} />
          </linearGradient>
          <linearGradient id={gradId2} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={palette.secondary} stopOpacity={0.22} />
            <stop offset="95%" stopColor={palette.secondary} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        {visual.showGrid && (
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        )}
        <XAxis
          dataKey="name"
          tick={{ fontSize: 11.5, fill: tickColor }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          width={62}
          tick={{ fontSize: 11, fill: tickColor }}
          tickFormatter={(v) => formatValue(Number(v), metricField.dataType, true)}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(val: unknown, name: unknown) => [
            formatValue(
              Number(val),
              name === 'secondary' ? secMetricField?.dataType : metricField.dataType,
              false
            ),
            name === 'secondary' ? secMetricField?.label || 'Comparativo' : metricField.label,
          ]}
        />
        {secMetricField && (
          <Legend
            wrapperStyle={{ fontSize: 11 }}
            formatter={(v) => (v === 'secondary' ? secMetricField.label : metricField.label)}
          />
        )}
        <Area
          type="monotone"
          dataKey="value"
          stroke={palette.primary}
          strokeWidth={2.2}
          fillOpacity={1}
          fill={`url(#${gradId})`}
          activeDot={{
            r: 5,
            onClick: (_e, payload) => {
              const name = (payload as { payload?: { name?: string } })?.payload?.name;
              if (name) onToggleFilter(dimField.id, name);
            },
          }}
        />
        {secMetricField && (
          <Area
            type="monotone"
            dataKey="secondary"
            stroke={palette.secondary}
            strokeWidth={2}
            fillOpacity={1}
            fill={`url(#${gradId2})`}
          />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
};
