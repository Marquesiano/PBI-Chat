import React, { useState } from 'react';
import { X } from 'lucide-react';
import { DATASETS, REPORT_TEMPLATES } from '../mockData';
import type { ReportPriority, ReportTemplate, ReportTheme } from '../types';

interface NewRequestModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    area: string;
    requester: string;
    requesterRole: string;
    developer: string;
    priority: ReportPriority;
    dueDate: string;
    objective: string;
    datasetId: string;
    theme: ReportTheme;
    template?: ReportTemplate;
  }) => void;
}

export const NewRequestModal: React.FC<NewRequestModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [area, setArea] = useState('Riscos');
  const [requester, setRequester] = useState('João Mendes');
  const [developer, setDeveloper] = useState('Maria Silva');
  const [priority, setPriority] = useState<ReportPriority>('Alta');
  const [dueDate, setDueDate] = useState('2027-01-30');
  const [datasetId, setDatasetId] = useState(DATASETS[0].id);
  const [templateId, setTemplateId] = useState<string>('tpl-riscos');
  const [objective, setObjective] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const tpl = REPORT_TEMPLATES.find((t) => t.id === templateId);
    onCreate({
      title,
      area,
      requester,
      requesterRole: `Área de ${area || 'Negócios'}`,
      developer,
      priority,
      dueDate,
      objective,
      datasetId,
      theme: tpl ? tpl.theme : 'executivo',
      template: tpl,
    });
    setTitle('');
    setObjective('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-[580px] rounded-lg border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
              Novo Pedido de Relatório Power BI
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Desenhe visualmente o que precisa e encaminhe o blueprint pronto para o dev.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
              Nome do relatório *
            </label>
            <input
              required
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Painel de Limites e Concentração de Crédito"
              className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Área de negócio
              </label>
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Solicitante
              </label>
              <input
                type="text"
                value={requester}
                onChange={(e) => setRequester(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Dev responsável
              </label>
              <input
                type="text"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Prioridade
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ReportPriority)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="Alta">Alta</option>
                <option value="Média">Média</option>
                <option value="Baixa">Baixa</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Prazo desejado
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[12.5px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Começar com
              </label>
              <select
                value={templateId}
                onChange={(e) => {
                  setTemplateId(e.target.value);
                  const found = REPORT_TEMPLATES.find((t) => t.id === e.target.value);
                  if (found) setDatasetId(found.datasetId);
                }}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">Canvas em branco</option>
                {REPORT_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    Template: {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
                Base fictícia
              </label>
              <select
                value={datasetId}
                disabled={Boolean(templateId)}
                onChange={(e) => setDatasetId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {DATASETS.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-slate-700 dark:text-slate-300">
              Objetivo de negócio
            </label>
            <textarea
              rows={2}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Qual decisão esse painel deve apoiar?"
              className="w-full resize-none rounded-md border border-slate-200 bg-white p-2.5 text-[13px] focus:border-[#0F2B5B] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-md border border-slate-200 px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-9 rounded-md bg-[#0F2B5B] px-4 text-[13px] font-medium text-white hover:bg-[#173d7c] dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              Criar e abrir no Estúdio
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
