export type FieldDataType = 'text' | 'number' | 'currency' | 'percent' | 'date';
export type FieldRole = 'dimension' | 'metric' | 'date';

export interface FieldDef {
  id: string;
  label: string;
  columnName: string;
  dataType: FieldDataType;
  role: FieldRole;
  description: string;
}

export interface DatasetRow {
  [key: string]: string | number;
}

export interface DatasetDef {
  id: string;
  name: string;
  domain: string;
  sourceHint: string;
  description: string;
  fields: FieldDef[];
  rows: DatasetRow[];
}

export type VisualType =
  | 'kpi'
  | 'bar'
  | 'column'
  | 'line'
  | 'area'
  | 'donut'
  | 'funnel'
  | 'table'
  | 'slicer';

export type AggregationType = 'sum' | 'avg' | 'count' | 'max' | 'min';

export type DevStatus = 'pendente' | 'em_analise' | 'duvida' | 'em_dev' | 'pronto';

export type ReportTheme = 'executivo' | 'ocean' | 'slate' | 'forest';

export type ReportStatus =
  | 'Rascunho'
  | 'Enviado ao Dev'
  | 'Em Desenvolvimento'
  | 'Em Revisão'
  | 'Aprovado';

export type ReportPriority = 'Alta' | 'Média' | 'Baixa';

export interface VisualComment {
  id: string;
  author: string;
  role: 'solicitante' | 'dev';
  text: string;
  createdAt: string;
}

export interface VisualItem {
  id: string;
  type: VisualType;
  title: string;
  subtitle?: string;
  colSpan: 3 | 4 | 6 | 8 | 12;
  rowSpan: 1 | 2 | 3;
  datasetId: string;
  dimensionField?: string;
  metricField?: string;
  secondaryMetricField?: string;
  tableColumns?: string[];
  filterField?: string;
  aggregation: AggregationType;
  showLabels: boolean;
  showGrid: boolean;
  maxItems: number;
  sortBy: 'value_desc' | 'value_asc' | 'label_asc';
  targetValue?: number;
  kpiUnitHint?: string;
  businessRule: string;
  daxOverride?: string;
  devStatus: DevStatus;
  comments: VisualComment[];
}

export interface ReportPage {
  id: string;
  name: string;
  description: string;
  visuals: VisualItem[];
}

export interface ReportBlueprint {
  id: string;
  code: string;
  title: string;
  area: string;
  requester: string;
  requesterRole: string;
  developer: string;
  priority: ReportPriority;
  status: ReportStatus;
  dueDate: string;
  objective: string;
  datasetId: string;
  theme: ReportTheme;
  updatedAt: string;
  pages: ReportPage[];
}

export interface ReportTemplate {
  id: string;
  name: string;
  area: string;
  description: string;
  datasetId: string;
  theme: ReportTheme;
  visualCount: number;
  pageCount: number;
  buildPages: () => ReportPage[];
}

export type StudioMode = 'design' | 'preview' | 'dev';
export type AppView = 'studio' | 'requests' | 'spec' | 'templates';
export type AuthorPersona = 'solicitante' | 'dev';

export interface ActiveFilterMap {
  [fieldId: string]: string;
}
