import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Download } from 'lucide-react';
import type { ReportBlueprint } from '../types';
import {
  AGGREGATION_LABELS,
  DEV_STATUS_META,
  VISUAL_TYPE_LABELS,
  computeBlueprintProgress,
  generateDaxFormula,
  generateMarkdownSpec,
  getDatasetById,
} from '../analytics';

interface SpecViewProps {
  blueprint: ReportBlueprint;
  onBackToStudio: () => void;
}

export const SpecView: React.FC<SpecViewProps> = ({ blueprint, onBackToStudio }) => {
  const [copiedMd, setCopiedMd] = useState(false);
  const dataset = useMemo(() => getDatasetById(blueprint.datasetId), [blueprint.datasetId]);
  const progress = useMemo(() => computeBlueprintProgress(blueprint), [blueprint]);

  const usedFields = useMemo(() => {
    const ids = new Set<string>();
    blueprint.pages.forEach((p) =>
      p.visuals.forEach((v) => {
        if (v.dimensionField) ids.add(v.dimensionField);
        if (v.metricField) ids.add(v.metricField);
        if (v.secondaryMetricField) ids.add(v.secondaryMetricField);
        if (v.filterField) ids.add(v.filterField);
        v.tableColumns?.forEach((c) => ids.add(c));
      })
    );
    return dataset.fields.filter((f) => ids.has(f.id));
  }, [blueprint.pages, dataset.fields]);

  const handleCopyMarkdown = () => {
    const md = generateMarkdownSpec(blueprint);
    navigator.clipboard?.writeText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2000);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(blueprint, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${blueprint.code.toLowerCase()}-blueprint.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8">
      <button
        type="button"
        onClick={onBackToStudio}
        className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Voltar ao Estúdio
      </button>

      {/* Dossier Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <p className="font-mono text-[12px] text-slate-500 dark:text-slate-400">
            {blueprint.code} · {blueprint.area} · Prioridade {blueprint.priority}
          </p>
          <h1 className="mt-1 font-display text-[26px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {blueprint.title}
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">
            {blueprint.objective}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copiedMd ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedMd ? 'Markdown copiado' : 'Copiar Markdown'}
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#0F2B5B] px-3.5 text-[12.5px] font-medium text-white hover:bg-[#173d7c] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar JSON
          </button>
        </div>
      </div>

      {/* Metadata Strip */}
      <dl className="grid grid-cols-2 gap-4 border-b border-slate-200 py-5 sm:grid-cols-4 dark:border-slate-800">
        <div>
          <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Solicitante</dt>
          <dd className="mt-0.5 text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
            {blueprint.requester}
          </dd>
          <dd className="text-[12px] text-slate-500 dark:text-slate-400">
            {blueprint.requesterRole}
          </dd>
        </div>
        <div>
          <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Dev responsável</dt>
          <dd className="mt-0.5 text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
            {blueprint.developer}
          </dd>
          <dd className="text-[12px] text-slate-500 dark:text-slate-400">Power BI</dd>
        </div>
        <div>
          <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Fonte de dados</dt>
          <dd className="mt-0.5 font-mono text-[12px] font-medium text-slate-900 dark:text-slate-100">
            {dataset.sourceHint}
          </dd>
          <dd className="text-[12px] text-slate-500 dark:text-slate-400">{dataset.name}</dd>
        </div>
        <div>
          <dt className="text-[11.5px] text-slate-500 dark:text-slate-400">Entrega prevista</dt>
          <dd className="mt-0.5 font-mono text-[13px] font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {blueprint.dueDate.split('-').reverse().join('/')}
          </dd>
          <dd className="text-[12px] text-slate-500 tabular-nums dark:text-slate-400">
            {progress.done}/{progress.total} visuais prontos
          </dd>
        </div>
      </dl>

      {/* Required Columns Dictionary */}
      <section className="mt-8">
        <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
          Dicionário de Campos Necessários ({usedFields.length})
        </h2>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          Lista consolidada automaticamente a partir dos visuais desenhados nas páginas do blueprint.
        </p>

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-2">Campo</th>
                <th className="px-4 py-2">Coluna sugerida</th>
                <th className="px-4 py-2">Tipo</th>
                <th className="px-4 py-2">Papel</th>
                <th className="px-4 py-2">Descrição</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {usedFields.map((f) => (
                <tr key={f.id}>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                    {f.label}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                    {f.columnName}
                  </td>
                  <td className="px-4 py-2 font-mono text-[11.5px] text-slate-500">
                    {f.dataType}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">
                    {f.role === 'date' ? 'Data' : f.role === 'metric' ? 'Métrica' : 'Dimensão'}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-400">
                    {f.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Page-by-page Visual Inventory */}
      <section className="mt-10 space-y-8">
        {blueprint.pages.map((p, idx) => (
          <div key={p.id}>
            <div className="border-b border-slate-200 pb-2 dark:border-slate-800">
              <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
                Página {idx + 1}: {p.name}
              </h2>
              <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
                {p.description}
              </p>
            </div>
            <div className="mt-4 space-y-3">
              {p.visuals.map((v) => {
                const meta = DEV_STATUS_META[v.devStatus];
                return (
                  <div
                    key={v.id}
                    className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                          {v.title}
                        </h3>
                        <p className="text-[12px] text-slate-500 dark:text-slate-400">
                          {VISUAL_TYPE_LABELS[v.type]} · {v.colSpan}/12 colunas · Altura {v.rowSpan}
                          {v.metricField ? ` · ${AGGREGATION_LABELS[v.aggregation]} de ${v.metricField}` : ''}
                        </p>
                      </div>
                      <span className={`flex items-center gap-1.5 text-[12px] font-medium ${meta.colorClass}`}>
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        {meta.label}
                      </span>
                    </div>
                    {v.businessRule && (
                      <p className="mt-2.5 text-[12.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                        <strong className="font-semibold text-slate-900 dark:text-slate-100">
                          Regra de negócio:{' '}
                        </strong>
                        {v.businessRule}
                      </p>
                    )}
                    <pre className="mt-3 overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                      {generateDaxFormula(v, dataset)}
                    </pre>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
};
