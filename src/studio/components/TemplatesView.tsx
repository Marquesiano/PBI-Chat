import React from 'react';
import { ArrowRight } from 'lucide-react';
import { REPORT_TEMPLATES, THEME_PALETTES } from '../mockData';
import type { ReportTemplate } from '../types';

interface TemplatesViewProps {
  onUseTemplate: (template: ReportTemplate) => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({ onUseTemplate }) => {
  return (
    <div className="mx-auto max-w-[1280px] px-5 py-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-[24px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Templates Prontos por Área
        </h1>
        <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
          Comece um novo pedido a partir de uma estrutura testada. Depois, personalize visuais, filtros e regras de negócio direto no Estúdio.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
        {REPORT_TEMPLATES.map((tpl) => {
          const palette = THEME_PALETTES[tpl.theme];
          return (
            <div
              key={tpl.id}
              className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              {/* Clean schematic wireframe preview of the Power BI layout */}
              <div className="border-b border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4 h-4 rounded bg-slate-200/90 dark:bg-slate-800" />
                  <div className="col-span-4 h-4 rounded bg-slate-200/90 dark:bg-slate-800" />
                  <div className="col-span-4 h-4 rounded bg-slate-200/90 dark:bg-slate-800" />
                  <div className="col-span-3 h-10 rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                    <div className="h-1.5 w-8 rounded bg-slate-300 dark:bg-slate-700" />
                    <div
                      className="mt-1.5 h-3 w-12 rounded-sm"
                      style={{ backgroundColor: palette.primary }}
                    />
                  </div>
                  <div className="col-span-3 h-10 rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                    <div className="h-1.5 w-8 rounded bg-slate-300 dark:bg-slate-700" />
                    <div
                      className="mt-1.5 h-3 w-10 rounded-sm"
                      style={{ backgroundColor: palette.secondary }}
                    />
                  </div>
                  <div className="col-span-3 h-10 rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                    <div className="h-1.5 w-8 rounded bg-slate-300 dark:bg-slate-700" />
                    <div className="mt-1.5 h-3 w-11 rounded-sm bg-slate-400" />
                  </div>
                  <div className="col-span-3 h-10 rounded border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                    <div className="h-1.5 w-8 rounded bg-slate-300 dark:bg-slate-700" />
                    <div className="mt-1.5 h-3 w-9 rounded-sm bg-slate-300 dark:bg-slate-700" />
                  </div>
                  <div className="col-span-8 flex h-20 items-end gap-1.5 rounded border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                    {[38, 62, 50, 78, 66, 92, 74, 86].map((h, idx) => (
                      <div
                        key={idx}
                        className="flex-1 rounded-t-[2px]"
                        style={{
                          height: `${h}%`,
                          backgroundColor: idx % 2 === 0 ? palette.primary : palette.secondary,
                          opacity: idx % 2 === 0 ? 0.9 : 0.65,
                        }}
                      />
                    ))}
                  </div>
                  <div className="col-span-4 flex h-20 items-center justify-center rounded border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                    <div
                      className="h-12 w-12 rounded-full border-[6px]"
                      style={{
                        borderColor: `${palette.primary} ${palette.secondary} ${palette.colors[2]} #cbd5e1`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <p className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                    {tpl.area} · {tpl.pageCount}{' '}
                    {tpl.pageCount === 1 ? 'página' : 'páginas'} · {tpl.visualCount} visuais
                  </p>
                  <h2 className="mt-1 font-display text-[17px] font-bold text-slate-900 dark:text-slate-100">
                    {tpl.name}
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {tpl.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    {palette.colors.slice(0, 4).map((c) => (
                      <span
                        key={c}
                        className="h-3 w-3 rounded-[2px]"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUseTemplate(tpl)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F2B5B] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#173d7c] dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    Usar template
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
