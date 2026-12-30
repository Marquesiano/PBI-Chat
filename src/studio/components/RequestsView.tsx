import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Copy, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { ReportBlueprint, ReportStatus } from '../types';
import { computeBlueprintProgress, getDatasetById } from '../analytics';

interface RequestsViewProps {
  blueprints: ReportBlueprint[];
  activeBlueprintId: string;
  onOpenInStudio: (id: string) => void;
  onOpenSpec: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onChangeStatus: (id: string, status: ReportStatus) => void;
  onNewRequest: () => void;
  onResetDemo: () => void;
}

const ALL_STATUSES: Array<'Todos' | ReportStatus> = [
  'Todos',
  'Rascunho',
  'Enviado ao Dev',
  'Em Desenvolvimento',
  'Em Revisão',
  'Aprovado',
];

const STATUS_DOT: Record<ReportStatus, string> = {
  Rascunho: '#94A3B8',
  'Enviado ao Dev': '#D97706',
  'Em Desenvolvimento': '#2563EB',
  'Em Revisão': '#0D9488',
  Aprovado: '#16A34A',
};

export const RequestsView: React.FC<RequestsViewProps> = ({
  blueprints,
  activeBlueprintId,
  onOpenInStudio,
  onOpenSpec,
  onDuplicate,
  onDelete,
  onChangeStatus,
  onNewRequest,
  onResetDemo,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | ReportStatus>('Todos');

  const filtered = useMemo(() => {
    return blueprints.filter((bp) => {
      if (statusFilter !== 'Todos' && bp.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        bp.title.toLowerCase().includes(q) ||
        bp.code.toLowerCase().includes(q) ||
        bp.area.toLowerCase().includes(q) ||
        bp.requester.toLowerCase().includes(q) ||
        bp.developer.toLowerCase().includes(q)
      );
    });
  }, [blueprints, search, statusFilter]);

  const totals = useMemo(() => {
    const active = blueprints.filter((b) => b.status === 'Em Desenvolvimento').length;
    const questions = blueprints.reduce(
      (acc, b) => acc + computeBlueprintProgress(b).questions,
      0
    );
    const visuals = blueprints.reduce(
      (acc, b) => acc + computeBlueprintProgress(b).total,
      0
    );
    return { total: blueprints.length, active, questions, visuals };
  }, [blueprints]);

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Pedidos de Relatório
          </h1>
          <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
            Blueprints enviados pelas áreas de negócio para o time de desenvolvimento Power BI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar exemplos
          </button>
          <button
            type="button"
            onClick={onNewRequest}
            className="h-9 rounded-md bg-[#0F2B5B] px-4 text-[13px] font-medium text-white hover:bg-[#173d7c] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Novo pedido
          </button>
        </div>
      </div>

      {/* Hairline summary strip — no card sandwiches */}
      <div className="mt-7 grid grid-cols-2 divide-y divide-slate-200 border-y border-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
        {[
          { label: 'Total de pedidos', value: totals.total },
          { label: 'Em desenvolvimento', value: totals.active },
          { label: 'Visuais desenhados', value: totals.visuals },
          { label: 'Dúvidas em aberto', value: totals.questions, alert: totals.questions > 0 },
        ].map((stat) => (
          <div key={stat.label} className="py-4 sm:px-5 sm:first:pl-0">
            <p className="text-[12px] text-slate-500 dark:text-slate-400">{stat.label}</p>
            <p
              className={`mt-1 font-display text-[26px] font-bold tracking-tight tabular-nums ${
                stat.alert
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-slate-50'
              }`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800">
          {ALL_STATUSES.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`relative whitespace-nowrap px-3 py-2 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'text-[#0F2B5B] dark:text-blue-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {st}
                {active && (
                  <span className="absolute right-2 bottom-0 left-2 h-[2px] bg-[#0F2B5B] dark:bg-blue-400" />
                )}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pedido, área ou pessoa..."
            className="h-8 w-full rounded-md border border-slate-200 bg-white pr-3 pl-8 text-[12.5px] text-slate-800 focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* High-density Table */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-[13px] text-slate-500 dark:text-slate-400">
            Nenhum pedido encontrado com os filtros atuais.
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11.5px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <th className="px-4 py-2.5">Relatório</th>
                <th className="px-4 py-2.5">Área / Solicitante</th>
                <th className="px-4 py-2.5">Dev PBI</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Progresso</th>
                <th className="px-4 py-2.5">Prazo</th>
                <th className="px-4 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((bp) => {
                const prog = computeBlueprintProgress(bp);
                const ds = getDatasetById(bp.datasetId);
                const isActive = bp.id === activeBlueprintId;
                return (
                  <tr
                    key={bp.id}
                    className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      isActive ? 'bg-blue-50/40 dark:bg-blue-950/15' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenInStudio(bp.id)}
                        className="text-left hover:underline"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {bp.title}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {bp.code} · {ds.name}
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {bp.requester}
                      </div>
                      <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                        {bp.area}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {bp.developer}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: STATUS_DOT[bp.status] }}
                        />
                        <select
                          value={bp.status}
                          onChange={(e) =>
                            onChangeStatus(bp.id, e.target.value as ReportStatus)
                          }
                          className="bg-transparent text-[12.5px] font-medium text-slate-800 focus:outline-none dark:text-slate-200"
                        >
                          {ALL_STATUSES.filter((s) => s !== 'Todos').map((s) => (
                            <option key={s} value={s} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="h-full rounded-full bg-[#0F2B5B] dark:bg-blue-400"
                            style={{ width: `${prog.percent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11.5px] text-slate-600 tabular-nums dark:text-slate-300">
                          {prog.done}/{prog.total}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-slate-600 tabular-nums dark:text-slate-400">
                      {bp.dueDate.split('-').reverse().join('/')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenInStudio(bp.id)}
                          title="Abrir no Estúdio"
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium text-[#0F2B5B] hover:bg-slate-100 dark:text-blue-400 dark:hover:bg-slate-800"
                        >
                          Abrir
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenSpec(bp.id)}
                          title="Ver especificação técnica"
                          className="rounded px-2 py-1 text-[12px] text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          Spec
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicate(bp.id)}
                          title="Duplicar pedido"
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {blueprints.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDelete(bp.id)}
                            title="Excluir pedido"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
