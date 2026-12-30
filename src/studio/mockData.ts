import type {
  DatasetDef,
  DatasetRow,
  ReportBlueprint,
  ReportPage,
  ReportTemplate,
  ReportTheme,
} from './types';

export const THEME_PALETTES: Record<
  ReportTheme,
  {
    label: string;
    primary: string;
    secondary: string;
    colors: string[];
    accentSoft: string;
  }
> = {
  executivo: {
    label: 'Executivo Azul',
    primary: '#0F2B5B',
    secondary: '#2563EB',
    colors: ['#0F2B5B', '#2563EB', '#0EA5E9', '#64748B', '#D97706', '#DC2626'],
    accentSoft: '#EFF6FF',
  },
  ocean: {
    label: 'Oceano Petróleo',
    primary: '#0E4F66',
    secondary: '#0891B2',
    colors: ['#0E4F66', '#0891B2', '#14B8A6', '#475569', '#F59E0B', '#E11D48'],
    accentSoft: '#ECFEFF',
  },
  slate: {
    label: 'Grafite Corporativo',
    primary: '#1E293B',
    secondary: '#475569',
    colors: ['#1E293B', '#475569', '#0D9488', '#6366F1', '#D97706', '#B91C1C'],
    accentSoft: '#F1F5F9',
  },
  forest: {
    label: 'Verde Analítico',
    primary: '#14532D',
    secondary: '#15803D',
    colors: ['#14532D', '#16A34A', '#0D9488', '#475569', '#CA8A04', '#DC2626'],
    accentSoft: '#F0FDF4',
  },
};

// Seed determinístico para dados fictícios consistentes
function buildRiscosRows(): DatasetRow[] {
  const meses = ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];
  const segmentos = ['Agro & Alimentos', 'Energia', 'Indústria', 'Logística', 'Varejo'];
  const ratings = ['AA', 'A', 'B', 'C', 'D'];
  const regioes = ['Sudeste', 'Sul', 'Centro-Oeste', 'Nordeste'];
  const statuses = ['Adimplente', 'Atenção', 'Em Atraso', 'Renegociado'];
  const clientes = [
    'Grupo Aurora Sul',
    'Cerrado Agro S.A.',
    'TermoVerde Energia',
    'Atlas Logística',
    'Metalúrgica Vale Norte',
    'Rede Mercantil Sul',
    'BioGrãos Exportadora',
    'Rodovia Brasil Cargas',
    'Fábrica Delta Plásticos',
    'SuperVarejo Litoral',
    'Horizonte Solar',
    'Serrana Alimentos',
  ];

  const rows: DatasetRow[] = [];
  let idx = 1;
  meses.forEach((mes, mIdx) => {
    segmentos.forEach((segmento, sIdx) => {
      const ratingIdx = (mIdx + sIdx * 2) % ratings.length;
      const rating = ratings[ratingIdx];
      const regiao = regioes[(mIdx + sIdx) % regioes.length];
      const status =
        rating === 'D'
          ? mIdx % 2 === 0
            ? 'Em Atraso'
            : 'Renegociado'
          : rating === 'C'
          ? 'Atenção'
          : sIdx === 4 && mIdx >= 4
          ? 'Em Atraso'
          : 'Adimplente';

      const baseExpo = [18400000, 14200000, 11800000, 9600000, 7400000][sIdx];
      const trend = 1 + mIdx * 0.045 + (sIdx % 2 === 0 ? 0.03 : -0.015);
      const exposicao = Math.round(baseExpo * trend);
      const pddFactor =
        rating === 'D' ? 0.24 : rating === 'C' ? 0.11 : rating === 'B' ? 0.045 : rating === 'A' ? 0.018 : 0.008;
      const provisao = Math.round(exposicao * pddFactor);
      const vencido =
        status === 'Em Atraso'
          ? Math.round(exposicao * (0.28 + (mIdx % 3) * 0.06))
          : status === 'Renegociado'
          ? Math.round(exposicao * 0.14)
          : status === 'Atenção'
          ? Math.round(exposicao * 0.06)
          : 0;
      const limite = Math.round(exposicao * (1.22 + (sIdx % 3) * 0.08));
      const utilizacao = Number(((exposicao / limite) * 100).toFixed(1));
      const inadimplencia = Number(((vencido / exposicao) * 100).toFixed(1));
      const cliente = clientes[(mIdx * 2 + sIdx) % clientes.length];

      rows.push({
        id_operacao: `OP-${String(202600 + idx).padStart(6, '0')}`,
        mes_ref: mes,
        cliente,
        segmento,
        regiao,
        rating,
        status_carteira: status,
        exposicao_total: exposicao,
        provisao_pdd: provisao,
        valor_vencido: vencido,
        limite_aprovado: limite,
        utilizacao_pct: utilizacao,
        inadimplencia_pct: inadimplencia,
      });
      idx += 1;
    });
  });

  // Adiciona mais algumas operações em atraso / renegociado para enriquecer funil e tabela
  const extras: Array<[string, string, string, string, string, string, number, number]> = [
    ['06/2026', 'Construtora Pilar', 'Indústria', 'Sudeste', 'D', 'Em Atraso', 12900000, 4120000],
    ['06/2026', 'Varejo Express BR', 'Varejo', 'Nordeste', 'C', 'Renegociado', 6800000, 1250000],
    ['05/2026', 'TransSul Frotas', 'Logística', 'Sul', 'C', 'Atenção', 8400000, 740000],
    ['05/2026', 'AgroCampo Ltda', 'Agro & Alimentos', 'Centro-Oeste', 'B', 'Adimplente', 15200000, 0],
    ['04/2026', 'Energia Oeste S.A.', 'Energia', 'Centro-Oeste', 'A', 'Adimplente', 19400000, 0],
    ['04/2026', 'MetalSul Peças', 'Indústria', 'Sul', 'D', 'Em Atraso', 7100000, 2650000],
  ];

  extras.forEach(([mes, cliente, segmento, regiao, rating, status, expo, venc]) => {
    const provisao = Math.round(expo * (rating === 'D' ? 0.25 : rating === 'C' ? 0.12 : 0.03));
    const limite = Math.round(expo * 1.18);
    rows.push({
      id_operacao: `OP-${String(202600 + idx).padStart(6, '0')}`,
      mes_ref: mes,
      cliente,
      segmento,
      regiao,
      rating,
      status_carteira: status,
      exposicao_total: expo,
      provisao_pdd: provisao,
      valor_vencido: venc,
      limite_aprovado: limite,
      utilizacao_pct: Number(((expo / limite) * 100).toFixed(1)),
      inadimplencia_pct: Number(((venc / expo) * 100).toFixed(1)),
    });
    idx += 1;
  });

  return rows;
}

function buildComercialRows(): DatasetRow[] {
  const meses = ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];
  const canais = ['Key Account', 'Distribuidores', 'Varejo Direto', 'Digital B2B'];
  const regioes = ['Sudeste', 'Sul', 'Centro-Oeste', 'Nordeste'];
  const familias = ['Linha Premium', 'Linha Core', 'Serviços'];
  const rows: DatasetRow[] = [];
  meses.forEach((mes, mIdx) => {
    canais.forEach((canal, cIdx) => {
      const regiao = regioes[(mIdx + cIdx) % regioes.length];
      const familia = familias[(mIdx + cIdx) % familias.length];
      const base = [4800000, 3400000, 2900000, 1750000][cIdx];
      const receita = Math.round(base * (1 + mIdx * 0.055 + (cIdx === 3 ? 0.12 : 0)));
      const meta = Math.round(base * (1.03 + mIdx * 0.04));
      const margem = Number((21 + ((cIdx * 3 + mIdx) % 9) * 1.1).toFixed(1));
      const pedidos = 85 + cIdx * 38 + mIdx * 12;
      const ticket = Math.round(receita / pedidos);
      rows.push({
        mes_ref: mes,
        canal,
        regiao,
        familia_produto: familia,
        receita_liquida: receita,
        meta_receita: meta,
        margem_pct: margem,
        qtd_pedidos: pedidos,
        ticket_medio: ticket,
      });
    });
  });
  return rows;
}

function buildLogisticaRows(): DatasetRow[] {
  const meses = ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];
  const hubs = ['CD Cajamar', 'CD Curitiba', 'CD Goiânia', 'CD Recife'];
  const transportadoras = ['Expresso Sul', 'RotaBrasil', 'NorteCarga', 'VeloTrans'];
  const rows: DatasetRow[] = [];
  meses.forEach((mes, mIdx) => {
    hubs.forEach((hub, hIdx) => {
      const transp = transportadoras[(mIdx + hIdx) % transportadoras.length];
      const entregas = 420 + hIdx * 95 + mIdx * 28;
      const otif = Number((88.5 + ((hIdx * 2 + mIdx) % 8) * 1.2).toFixed(1));
      const atrasos = Math.round(entregas * ((100 - otif) / 100));
      const custoFrete = Math.round(entregas * (165 + hIdx * 24 - mIdx * 3));
      const avariaPct = Number((0.4 + ((hIdx + mIdx) % 4) * 0.25).toFixed(2));
      rows.push({
        mes_ref: mes,
        hub_origem: hub,
        transportadora: transp,
        total_entregas: entregas,
        entregas_atrasadas: atrasos,
        otif_pct: otif,
        custo_frete: custoFrete,
        avaria_pct: avariaPct,
      });
    });
  });
  return rows;
}

function buildFinanceiroRows(): DatasetRow[] {
  const meses = ['01/2026', '02/2026', '03/2026', '04/2026', '05/2026', '06/2026'];
  const centros = ['Comercial', 'Operações', 'TI & Dados', 'Riscos & Compliance', 'Administrativo'];
  const rows: DatasetRow[] = [];
  meses.forEach((mes, mIdx) => {
    centros.forEach((centro, cIdx) => {
      const orcado = [980000, 1450000, 620000, 410000, 530000][cIdx];
      const variacaoFactor = cIdx === 2 && mIdx >= 3 ? 1.11 : cIdx === 1 ? 1.04 : 0.96 + (mIdx % 3) * 0.025;
      const realizado = Math.round(orcado * variacaoFactor);
      const desvio = realizado - orcado;
      const economiaPct = Number((((orcado - realizado) / orcado) * 100).toFixed(1));
      rows.push({
        mes_ref: mes,
        centro_custo: centro,
        orcado,
        realizado,
        desvio_valor: desvio,
        aderencia_pct: economiaPct,
      });
    });
  });
  return rows;
}

export const DATASETS: DatasetDef[] = [
  {
    id: 'riscos_credito',
    name: 'Carteira & Riscos de Crédito',
    domain: 'Riscos',
    sourceHint: 'dw_riscos.fato_exposicao_mensal',
    description:
      'Operações corporativas com exposição total, provisão PDD, atrasos, rating interno e utilização de limite.',
    fields: [
      { id: 'mes_ref', label: 'Mês de Referência', columnName: 'mes_ref', dataType: 'date', role: 'date', description: 'Período mensal de fechamento da carteira.' },
      { id: 'segmento', label: 'Segmento', columnName: 'segmento', dataType: 'text', role: 'dimension', description: 'Setor econômico do cliente.' },
      { id: 'regiao', label: 'Região', columnName: 'regiao', dataType: 'text', role: 'dimension', description: 'Macro-região geográfica da operação.' },
      { id: 'rating', label: 'Rating de Risco', columnName: 'rating', dataType: 'text', role: 'dimension', description: 'Classificação interna (AA menor risco até D maior risco).' },
      { id: 'status_carteira', label: 'Status da Carteira', columnName: 'status_carteira', dataType: 'text', role: 'dimension', description: 'Situação de pagamento da operação.' },
      { id: 'cliente', label: 'Cliente / Grupo', columnName: 'cliente', dataType: 'text', role: 'dimension', description: 'Razão social ou grupo econômico consolidado.' },
      { id: 'exposicao_total', label: 'Exposição Total', columnName: 'exposicao_total', dataType: 'currency', role: 'metric', description: 'Saldo total exposto a risco de crédito (R$).' },
      { id: 'provisao_pdd', label: 'Provisão PDD', columnName: 'provisao_pdd', dataType: 'currency', role: 'metric', description: 'Provisão estimada para perdas esperadas (R$).' },
      { id: 'valor_vencido', label: 'Valor Vencido', columnName: 'valor_vencido', dataType: 'currency', role: 'metric', description: 'Montante com atraso superior a 30 dias (R$).' },
      { id: 'limite_aprovado', label: 'Limite Aprovado', columnName: 'limite_aprovado', dataType: 'currency', role: 'metric', description: 'Limite máximo concedido pelo Comitê de Crédito.' },
      { id: 'utilizacao_pct', label: 'Utilização de Limite (%)', columnName: 'utilizacao_pct', dataType: 'percent', role: 'metric', description: 'Percentual consumido do limite aprovado.' },
      { id: 'inadimplencia_pct', label: 'Inadimplência (%)', columnName: 'inadimplencia_pct', dataType: 'percent', role: 'metric', description: 'Razão entre valor vencido e exposição total.' },
    ],
    rows: buildRiscosRows(),
  },
  {
    id: 'comercial_vendas',
    name: 'Performance Comercial & Metas',
    domain: 'Comercial',
    sourceHint: 'dw_comercial.fato_faturamento',
    description:
      'Receita líquida realizada vs meta por canal, região e família de produto, com margem e ticket médio.',
    fields: [
      { id: 'mes_ref', label: 'Mês de Referência', columnName: 'mes_ref', dataType: 'date', role: 'date', description: 'Mês de competência da venda.' },
      { id: 'canal', label: 'Canal de Venda', columnName: 'canal', dataType: 'text', role: 'dimension', description: 'Canal comercial responsável.' },
      { id: 'regiao', label: 'Região', columnName: 'regiao', dataType: 'text', role: 'dimension', description: 'Região de atendimento.' },
      { id: 'familia_produto', label: 'Família de Produto', columnName: 'familia_produto', dataType: 'text', role: 'dimension', description: 'Agrupamento de portfólio.' },
      { id: 'receita_liquida', label: 'Receita Líquida', columnName: 'receita_liquida', dataType: 'currency', role: 'metric', description: 'Faturamento líquido de impostos e devoluções.' },
      { id: 'meta_receita', label: 'Meta de Receita', columnName: 'meta_receita', dataType: 'currency', role: 'metric', description: 'Meta comercial planejada.' },
      { id: 'margem_pct', label: 'Margem (%)', columnName: 'margem_pct', dataType: 'percent', role: 'metric', description: 'Margem de contribuição média.' },
      { id: 'qtd_pedidos', label: 'Qtd. de Pedidos', columnName: 'qtd_pedidos', dataType: 'number', role: 'metric', description: 'Volume de pedidos faturados.' },
      { id: 'ticket_medio', label: 'Ticket Médio', columnName: 'ticket_medio', dataType: 'currency', role: 'metric', description: 'Receita média por pedido.' },
    ],
    rows: buildComercialRows(),
  },
  {
    id: 'logistica_otif',
    name: 'Operações Logísticas & OTIF',
    domain: 'Logística',
    sourceHint: 'dw_ops.fato_entregas_otif',
    description:
      'Indicadores de nível de serviço (OTIF), entregas atrasadas, custo de frete e avarias por CD e transportadora.',
    fields: [
      { id: 'mes_ref', label: 'Mês de Referência', columnName: 'mes_ref', dataType: 'date', role: 'date', description: 'Mês da expedição.' },
      { id: 'hub_origem', label: 'CD / Hub de Origem', columnName: 'hub_origem', dataType: 'text', role: 'dimension', description: 'Centro de distribuição responsável.' },
      { id: 'transportadora', label: 'Transportadora', columnName: 'transportadora', dataType: 'text', role: 'dimension', description: 'Operador logístico contratado.' },
      { id: 'total_entregas', label: 'Total de Entregas', columnName: 'total_entregas', dataType: 'number', role: 'metric', description: 'Quantidade total de romaneios entregues.' },
      { id: 'entregas_atrasadas', label: 'Entregas Atrasadas', columnName: 'entregas_atrasadas', dataType: 'number', role: 'metric', description: 'Entregas fora do prazo acordado.' },
      { id: 'otif_pct', label: 'OTIF (%)', columnName: 'otif_pct', dataType: 'percent', role: 'metric', description: 'Entregas no prazo e completas (On Time In Full).' },
      { id: 'custo_frete', label: 'Custo de Frete', columnName: 'custo_frete', dataType: 'currency', role: 'metric', description: 'Custo logístico consolidado.' },
      { id: 'avaria_pct', label: 'Índice de Avaria (%)', columnName: 'avaria_pct', dataType: 'percent', role: 'metric', description: 'Percentual de cargas com avaria.' },
    ],
    rows: buildLogisticaRows(),
  },
  {
    id: 'financeiro_fluxo',
    name: 'Orçamento vs Realizado',
    domain: 'Financeiro',
    sourceHint: 'dw_fin.fato_orcado_realizado',
    description:
      'Acompanhamento de despesas orçadas, realizadas e desvios por centro de custo.',
    fields: [
      { id: 'mes_ref', label: 'Mês de Referência', columnName: 'mes_ref', dataType: 'date', role: 'date', description: 'Mês contábil.' },
      { id: 'centro_custo', label: 'Centro de Custo', columnName: 'centro_custo', dataType: 'text', role: 'dimension', description: 'Diretoria ou centro orçamentário.' },
      { id: 'orcado', label: 'Valor Orçado', columnName: 'orcado', dataType: 'currency', role: 'metric', description: 'Orçamento aprovado.' },
      { id: 'realizado', label: 'Valor Realizado', columnName: 'realizado', dataType: 'currency', role: 'metric', description: 'Gasto efetivo contabilizado.' },
      { id: 'desvio_valor', label: 'Desvio (R$)', columnName: 'desvio_valor', dataType: 'currency', role: 'metric', description: 'Diferença entre realizado e orçado.' },
      { id: 'aderencia_pct', label: 'Folga / Estouro (%)', columnName: 'aderencia_pct', dataType: 'percent', role: 'metric', description: 'Positivo indica economia; negativo indica estouro.' },
    ],
    rows: buildFinanceiroRows(),
  },
];

export function buildRiscosPages(): ReportPage[] {
  return [
    {
      id: 'page-exec',
      name: 'Visão Executiva',
      description: 'Resumo consolidado da exposição, provisão PDD e evolução mensal para o Comitê de Riscos.',
      visuals: [
        {
          id: 'v-f1',
          type: 'slicer',
          title: 'Período',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          filterField: 'mes_ref',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Permite selecionar o mês de fechamento ou consolidar todo o semestre.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'v-f2',
          type: 'slicer',
          title: 'Segmento',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          filterField: 'segmento',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Filtro interativo sincronizado entre todas as páginas do relatório.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'v-f3',
          type: 'slicer',
          title: 'Rating',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          filterField: 'rating',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Isola carteiras mais críticas (C e D) para análise de provisão.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'v-k1',
          type: 'kpi',
          title: 'Exposição Total',
          subtitle: 'Saldo ativo da carteira',
          colSpan: 3,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'exposicao_total',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          targetValue: 420000000,
          businessRule: 'Soma do saldo devedor atualizado de todas as operações ativas na data-base.',
          devStatus: 'pronto',
          comments: [
            {
              id: 'c-1',
              author: 'João Mendes',
              role: 'solicitante',
              text: 'Considerar apenas operações com status diferente de Liquidado.',
              createdAt: '28/12 · 10:15',
            },
            {
              id: 'c-2',
              author: 'Maria Silva',
              role: 'dev',
              text: 'Perfeito! Vou aplicar o filtro fixo direto na view fato_exposicao_mensal.',
              createdAt: '28/12 · 14:40',
            },
          ],
        },
        {
          id: 'v-k2',
          type: 'kpi',
          title: 'Provisão PDD',
          subtitle: 'Perda esperada',
          colSpan: 3,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'provisao_pdd',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Provisão contábil calculada conforme rating interno e faixa de atraso.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'v-k3',
          type: 'kpi',
          title: 'Valor Vencido',
          subtitle: 'Atraso > 30 dias',
          colSpan: 3,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'valor_vencido',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Destacar em vermelho quando ultrapassar 8% da exposição total.',
          devStatus: 'duvida',
          comments: [
            {
              id: 'c-3',
              author: 'Maria Silva',
              role: 'dev',
              text: 'João, o limite de atraso aqui é D+30 ou D+90 (como no Comitê)?',
              createdAt: '29/12 · 09:20',
            },
          ],
        },
        {
          id: 'v-k4',
          type: 'kpi',
          title: 'Utilização de Limite',
          subtitle: 'Média da carteira',
          colSpan: 3,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'utilizacao_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          targetValue: 85,
          businessRule: 'Exibir média ponderada ou simples do percentual utilizado frente ao limite aprovado.',
          devStatus: 'em_analise',
          comments: [],
        },
        {
          id: 'v-c1',
          type: 'area',
          title: 'Evolução Mensal: Exposição vs Provisão',
          subtitle: 'Clique no mês para filtrar a página',
          colSpan: 8,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'mes_ref',
          metricField: 'exposicao_total',
          secondaryMetricField: 'provisao_pdd',
          aggregation: 'sum',
          showLabels: false,
          showGrid: true,
          maxItems: 12,
          sortBy: 'label_asc',
          businessRule: 'Mostrar série histórica dos últimos 6 meses com tooltip comparando Exposição e PDD.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'v-c2',
          type: 'donut',
          title: 'Exposição por Rating',
          subtitle: 'Participação relativa',
          colSpan: 4,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'rating',
          metricField: 'exposicao_total',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Ordenar do rating AA (menor risco) até D (maior risco).',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'v-c3',
          type: 'bar',
          title: 'Exposição por Segmento',
          subtitle: 'Top setores econômicos',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'segmento',
          metricField: 'exposicao_total',
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 6,
          sortBy: 'value_desc',
          businessRule: 'Ordenar do maior para o menor saldo exposto. Habilitar drill-down para Cliente.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'v-c4',
          type: 'column',
          title: 'Valor Vencido por Região',
          subtitle: 'Concentração geográfica do atraso',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'regiao',
          metricField: 'valor_vencido',
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 6,
          sortBy: 'value_desc',
          businessRule: 'Comparar inadimplência nominal entre praças regionais.',
          devStatus: 'pendente',
          comments: [],
        },
      ],
    },
    {
      id: 'page-carteira',
      name: 'Carteira & Vencidos',
      description: 'Análise de status de cobrança, concentração por cliente e alertas de atraso.',
      visuals: [
        {
          id: 'v-p2-f1',
          type: 'slicer',
          title: 'Status da Carteira',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          filterField: 'status_carteira',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Permite isolar operações Renegociadas ou Em Atraso.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'v-p2-f2',
          type: 'slicer',
          title: 'Região',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          filterField: 'regiao',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Segmentação por diretoria regional.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'v-p2-c1',
          type: 'funnel',
          title: 'Distribuição por Status',
          subtitle: 'Saldo consolidado em cada faixa',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'status_carteira',
          metricField: 'exposicao_total',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 5,
          sortBy: 'value_desc',
          businessRule: 'Visual em funil para acompanhar proporção de carteira saudável vs renegociada/atraso.',
          devStatus: 'em_analise',
          comments: [],
        },
        {
          id: 'v-p2-c2',
          type: 'line',
          title: 'Taxa de Inadimplência (%)',
          subtitle: 'Tendência mensal média',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'riscos_credito',
          dimensionField: 'mes_ref',
          metricField: 'inadimplencia_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: true,
          maxItems: 12,
          sortBy: 'label_asc',
          businessRule: 'Incluir linha de meta interna em 5,5% quando publicado no Power BI.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'v-p2-t1',
          type: 'table',
          title: 'Detalhamento das Operações em Risco',
          subtitle: 'Base analítica para exportação em Excel',
          colSpan: 12,
          rowSpan: 3,
          datasetId: 'riscos_credito',
          tableColumns: [
            'mes_ref',
            'cliente',
            'segmento',
            'rating',
            'status_carteira',
            'exposicao_total',
            'provisao_pdd',
            'valor_vencido',
          ],
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 12,
          sortBy: 'value_desc',
          businessRule: 'Permitir ordenar por Valor Vencido e exportar diretamente para CSV/XLSX.',
          devStatus: 'em_analise',
          comments: [],
        },
      ],
    },
    {
      id: 'page-detalhe',
      name: 'Detalhamento Operacional',
      description: 'Matriz completa por cliente e segmento para conferência do time de Riscos.',
      visuals: [
        {
          id: 'v-p3-k1',
          type: 'kpi',
          title: 'Limite Aprovado',
          subtitle: 'Teto concedido',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'limite_aprovado',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Somatório dos limites vigentes no cadastro de crédito.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'v-p3-k2',
          type: 'kpi',
          title: 'Exposição Total',
          subtitle: 'Consumo atual',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'exposicao_total',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Saldo devedor aberto na competência.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'v-p3-k3',
          type: 'kpi',
          title: 'Inadimplência Média',
          subtitle: '% sobre exposição',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'riscos_credito',
          metricField: 'inadimplencia_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Acompanhar evolução mensal e sinalizar variações acima de +1,0 p.p.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'v-p3-t1',
          type: 'table',
          title: 'Consulta Analítica por Cliente',
          subtitle: 'Visão granular para auditoria interna',
          colSpan: 12,
          rowSpan: 3,
          datasetId: 'riscos_credito',
          tableColumns: [
            'id_operacao',
            'cliente',
            'regiao',
            'segmento',
            'rating',
            'limite_aprovado',
            'exposicao_total',
            'utilizacao_pct',
          ],
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 16,
          sortBy: 'value_desc',
          businessRule: 'Incluir busca livre por código da operação e nome do cliente.',
          devStatus: 'pendente',
          comments: [],
        },
      ],
    },
  ];
}

export function buildComercialPages(): ReportPage[] {
  return [
    {
      id: 'com-p1',
      name: 'Resumo Comercial',
      description: 'Receita líquida realizada vs meta por canal, região e família de produto.',
      visuals: [
        {
          id: 'com-f1',
          type: 'slicer',
          title: 'Mês',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'comercial_vendas',
          filterField: 'mes_ref',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Filtra todo o painel pelo mês de faturamento.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'com-f2',
          type: 'slicer',
          title: 'Canal de Venda',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'comercial_vendas',
          filterField: 'canal',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Isola desempenho por canal comercial.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'com-k1',
          type: 'kpi',
          title: 'Receita Líquida',
          subtitle: 'Acumulado no filtro',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'comercial_vendas',
          metricField: 'receita_liquida',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Receita líquida deduzindo impostos sobre vendas e devoluções.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'com-k2',
          type: 'kpi',
          title: 'Meta Comercial',
          subtitle: 'Planejamento mensal',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'comercial_vendas',
          metricField: 'meta_receita',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Meta validada pela diretoria comercial.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'com-k3',
          type: 'kpi',
          title: 'Margem Média',
          subtitle: 'Contribuição %',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'comercial_vendas',
          metricField: 'margem_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Margem bruta descontando frete e comissão.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'com-c1',
          type: 'column',
          title: 'Receita vs Meta por Mês',
          subtitle: 'Acompanhamento de atingimento',
          colSpan: 8,
          rowSpan: 2,
          datasetId: 'comercial_vendas',
          dimensionField: 'mes_ref',
          metricField: 'receita_liquida',
          secondaryMetricField: 'meta_receita',
          aggregation: 'sum',
          showLabels: false,
          showGrid: true,
          maxItems: 12,
          sortBy: 'label_asc',
          businessRule: 'Comparar realizado em colunas ao lado da meta.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'com-c2',
          type: 'donut',
          title: 'Participação por Canal',
          subtitle: 'Receita líquida',
          colSpan: 4,
          rowSpan: 2,
          datasetId: 'comercial_vendas',
          dimensionField: 'canal',
          metricField: 'receita_liquida',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 5,
          sortBy: 'value_desc',
          businessRule: 'Destacar participação de Digital B2B.',
          devStatus: 'pronto',
          comments: [],
        },
      ],
    },
  ];
}

export function buildLogisticaPages(): ReportPage[] {
  return [
    {
      id: 'log-p1',
      name: 'Nível de Serviço (OTIF)',
      description: 'Desempenho operacional de entregas por centro de distribuição e transportadora.',
      visuals: [
        {
          id: 'log-f1',
          type: 'slicer',
          title: 'CD / Hub de Origem',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'logistica_otif',
          filterField: 'hub_origem',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Comparar CDs individuais.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'log-f2',
          type: 'slicer',
          title: 'Transportadora',
          colSpan: 6,
          rowSpan: 1,
          datasetId: 'logistica_otif',
          filterField: 'transportadora',
          aggregation: 'count',
          showLabels: true,
          showGrid: false,
          maxItems: 6,
          sortBy: 'label_asc',
          businessRule: 'Filtrar SLA por operador logístico.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'log-k1',
          type: 'kpi',
          title: 'OTIF Médio',
          subtitle: 'Meta SLA: 95%',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'logistica_otif',
          metricField: 'otif_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          targetValue: 95,
          businessRule: 'Percentual de pedidos entregues no prazo e sem divergência.',
          devStatus: 'em_analise',
          comments: [],
        },
        {
          id: 'log-k2',
          type: 'kpi',
          title: 'Total de Entregas',
          subtitle: 'Volume expedido',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'logistica_otif',
          metricField: 'total_entregas',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Contagem consolidada de entregas concluídas.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'log-k3',
          type: 'kpi',
          title: 'Custo de Frete',
          subtitle: 'Despesa total',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'logistica_otif',
          metricField: 'custo_frete',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Somatório dos CT-es emitidos no período.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'log-c1',
          type: 'bar',
          title: 'OTIF por Transportadora',
          subtitle: 'Ranking de eficiência',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'logistica_otif',
          dimensionField: 'transportadora',
          metricField: 'otif_pct',
          aggregation: 'avg',
          showLabels: true,
          showGrid: true,
          maxItems: 6,
          sortBy: 'value_desc',
          businessRule: 'Classificar parceiros do melhor para o pior índice.',
          devStatus: 'pendente',
          comments: [],
        },
        {
          id: 'log-c2',
          type: 'area',
          title: 'Evolução de Entregas Atrasadas',
          subtitle: 'Tendência mensal',
          colSpan: 6,
          rowSpan: 2,
          datasetId: 'logistica_otif',
          dimensionField: 'mes_ref',
          metricField: 'entregas_atrasadas',
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 12,
          sortBy: 'label_asc',
          businessRule: 'Investigar picos de atraso sazonais.',
          devStatus: 'pendente',
          comments: [],
        },
      ],
    },
  ];
}

export function buildFinanceiroPages(): ReportPage[] {
  return [
    {
      id: 'fin-p1',
      name: 'Orçado vs Realizado',
      description: 'Controle mensal de despesas corporativas e desvios por centro de custo.',
      visuals: [
        {
          id: 'fin-k1',
          type: 'kpi',
          title: 'Orçado Total',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'financeiro_fluxo',
          metricField: 'orcado',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Budget anual aprovado pelo Conselho.',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'fin-k2',
          type: 'kpi',
          title: 'Realizado Total',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'financeiro_fluxo',
          metricField: 'realizado',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Lançamentos contábeis fechados (competência).',
          devStatus: 'pronto',
          comments: [],
        },
        {
          id: 'fin-k3',
          type: 'kpi',
          title: 'Desvio Líquido',
          colSpan: 4,
          rowSpan: 1,
          datasetId: 'financeiro_fluxo',
          metricField: 'desvio_valor',
          aggregation: 'sum',
          showLabels: true,
          showGrid: false,
          maxItems: 1,
          sortBy: 'value_desc',
          businessRule: 'Valores positivos representam estouro acima do orçamento.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'fin-c1',
          type: 'column',
          title: 'Orçado vs Realizado por Centro de Custo',
          colSpan: 12,
          rowSpan: 2,
          datasetId: 'financeiro_fluxo',
          dimensionField: 'centro_custo',
          metricField: 'orcado',
          secondaryMetricField: 'realizado',
          aggregation: 'sum',
          showLabels: false,
          showGrid: true,
          maxItems: 8,
          sortBy: 'value_desc',
          businessRule: 'Destacar centros que excedem 5% do budget planejado.',
          devStatus: 'em_dev',
          comments: [],
        },
        {
          id: 'fin-t1',
          type: 'table',
          title: 'Resumo Orçamentário',
          colSpan: 12,
          rowSpan: 2,
          datasetId: 'financeiro_fluxo',
          tableColumns: ['mes_ref', 'centro_custo', 'orcado', 'realizado', 'desvio_valor', 'aderencia_pct'],
          aggregation: 'sum',
          showLabels: true,
          showGrid: true,
          maxItems: 10,
          sortBy: 'value_desc',
          businessRule: 'Detalhe mensal para prestação de contas das diretorias.',
          devStatus: 'pendente',
          comments: [],
        },
      ],
    },
  ];
}

export const SEED_BLUEPRINTS: ReportBlueprint[] = [
  {
    id: 'bp-riscos-joao',
    code: 'REQ-2026-014',
    title: 'Monitor de Exposição e Riscos de Crédito',
    area: 'Riscos',
    requester: 'João Mendes',
    requesterRole: 'Coordenador de Riscos',
    developer: 'Maria Silva',
    priority: 'Alta',
    status: 'Em Desenvolvimento',
    dueDate: '2027-01-18',
    objective:
      'Consolidar a exposição da carteira corporativa, provisão PDD, atrasos acima de 30 dias e concentração por segmento e rating em um único painel executivo para o Comitê de Riscos.',
    datasetId: 'riscos_credito',
    theme: 'executivo',
    updatedAt: '29/12/2026 · 15:10',
    pages: buildRiscosPages(),
  },
  {
    id: 'bp-comercial-camila',
    code: 'REQ-2026-018',
    title: 'Painel Executivo de Receita & Metas',
    area: 'Comercial',
    requester: 'Camila Rocha',
    requesterRole: 'Gerente Comercial',
    developer: 'Maria Silva',
    priority: 'Alta',
    status: 'Enviado ao Dev',
    dueDate: '2027-01-24',
    objective:
      'Acompanhar faturamento líquido versus meta mensal por canal de venda e margem média de contribuição.',
    datasetId: 'comercial_vendas',
    theme: 'ocean',
    updatedAt: '28/12/2026 · 11:42',
    pages: buildComercialPages(),
  },
  {
    id: 'bp-logistica-rafael',
    code: 'REQ-2026-021',
    title: 'Controle de Entregas e OTIF',
    area: 'Logística',
    requester: 'Rafael Souza',
    requesterRole: 'Analista Sênior de Operações',
    developer: 'Lucas Ferreira',
    priority: 'Média',
    status: 'Rascunho',
    dueDate: '2027-02-05',
    objective:
      'Monitorar o índice de entregas no prazo e completas (OTIF) por transportadora e centro de distribuição.',
    datasetId: 'logistica_otif',
    theme: 'forest',
    updatedAt: '27/12/2026 · 17:05',
    pages: buildLogisticaPages(),
  },
  {
    id: 'bp-financeiro-fernanda',
    code: 'REQ-2026-024',
    title: 'Acompanhamento Orçamentário Mensal',
    area: 'Financeiro',
    requester: 'Fernanda Lima',
    requesterRole: 'Especialista de FP&A',
    developer: 'Maria Silva',
    priority: 'Média',
    status: 'Em Revisão',
    dueDate: '2027-01-12',
    objective:
      'Visão executiva de orçado versus realizado e principais desvios por centro de custo.',
    datasetId: 'financeiro_fluxo',
    theme: 'slate',
    updatedAt: '29/12/2026 · 09:30',
    pages: buildFinanceiroPages(),
  },
];

export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: 'tpl-riscos',
    name: 'Monitor de Riscos & Carteira',
    area: 'Riscos',
    description: 'Painel completo em 3 páginas com slicers sincronizados, KPIs de PDD e atraso, evolução mensal, rosca de rating, funil e matriz operacional.',
    datasetId: 'riscos_credito',
    theme: 'executivo',
    visualCount: 20,
    pageCount: 3,
    buildPages: buildRiscosPages,
  },
  {
    id: 'tpl-comercial',
    name: 'Executivo Comercial & Metas',
    area: 'Comercial',
    description: 'Acompanhamento de receita líquida, meta mensal, margem média e participação por canal de venda.',
    datasetId: 'comercial_vendas',
    theme: 'ocean',
    visualCount: 7,
    pageCount: 1,
    buildPages: buildComercialPages,
  },
  {
    id: 'tpl-logistica',
    name: 'Operações & SLA (OTIF)',
    area: 'Logística',
    description: 'Ranking de transportadoras, entregas atrasadas no tempo e comparativo de custo de frete entre CDs.',
    datasetId: 'logistica_otif',
    theme: 'forest',
    visualCount: 7,
    pageCount: 1,
    buildPages: buildLogisticaPages,
  },
  {
    id: 'tpl-financeiro',
    name: 'Orçado vs Realizado (FP&A)',
    area: 'Financeiro',
    description: 'Controle orçamentário por centro de custo com desvio líquido e tabela pronta para fechamento.',
    datasetId: 'financeiro_fluxo',
    theme: 'slate',
    visualCount: 5,
    pageCount: 1,
    buildPages: buildFinanceiroPages,
  },
];
