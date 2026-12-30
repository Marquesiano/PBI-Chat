import { ChatTableData, GenieClientError, GenieResponse, GenieTransport } from "./types";

/**
 * PONTO DE INTEGRAÇÃO FUTURA COM O DATABRICKS GENIE
 * ---------------------------------------------------------------------------
 * Nesta versão 1.0, o visual utiliza exclusivamente `DemoGenieTransport`
 * com respostas demonstrativas locais (sem nenhuma chamada de rede, token
 * ou credencial armazenada no arquivo .pbiviz).
 *
 * Para conectar ao Databricks Genie com segurança no futuro:
 *   1. NÃO coloque tokens pessoais (PAT) nem client_secret dentro do visual.
 *   2. Suba um backend corporativo autorizado (por exemplo, atrás de
 *      Microsoft Entra ID / OAuth por usuário) que faça o proxy para a API
 *      oficial do Databricks Genie (`/api/2.0/genie/one/responses` ou Space API).
 *   3. Adicione a permissão `WebAccess` em `capabilities.json` apontando
 *      somente para o domínio desse backend corporativo.
 *   4. Troque o retorno de `createGenieClient()` abaixo para instanciar
 *      `CorporateBackendGenieTransport`.
 */

function makeDemoConversationId(): string {
  const bytes = new Uint8Array(6);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return "demo-" + hex;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new GenieClientError("Consulta cancelada pelo usuário."));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new GenieClientError("Consulta cancelada pelo usuário."));
    };
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort);
  });
}

/**
 * Implementação demonstrativa (sem rede, sem tokens, 100% local).
 * Deixa explícito em toda resposta que os dados são simulados.
 */
export class DemoGenieTransport implements GenieTransport {
  public readonly isDemoMode = true;

  public async sendQuestion(
    question: string,
    conversationId: string | null,
    signal?: AbortSignal
  ): Promise<GenieResponse> {
    // Simula um breve tempo de processamento para validar indicador de carregamento.
    await sleepWithAbort(950, signal);

    const activeConversationId = conversationId || makeDemoConversationId();
    const normalized = question.toLowerCase();

    if (
      normalized.includes("atraso") ||
      normalized.includes("plano") ||
      normalized.includes("risco") ||
      normalized.includes("controladoria")
    ) {
      const demoTable: ChatTableData = {
        columns: ["Área (exemplo)", "Em atraso", "No prazo", "Total"],
        rows: [
          ["Riscos Corporativos", "7", "21", "28"],
          ["Controladoria Local", "4", "15", "19"],
          ["Compliance", "2", "11", "13"],
        ],
      };

      return {
        conversationId: activeConversationId,
        simulated: true,
        answer:
          "[Resposta demonstrativa — sem conexão real com o Databricks]\n\n" +
          "Este é um exemplo de como o Genie Chat exibirá respostas textuais acompanhadas de tabelas quando estiver conectado ao backend corporativo autorizado.\n\n" +
          "Contexto da conversa mantido nesta sessão para perguntas de acompanhamento.",
        table: demoTable,
      };
    }

    if (normalized.includes("tabela") || normalized.includes("resumo") || normalized.includes("compar")) {
      const demoTable: ChatTableData = {
        columns: ["Indicador (simulado)", "Mês anterior", "Atual", "Variação"],
        rows: [
          ["Itens concluídos", "142", "158", "+11,3%"],
          ["Pendências abertas", "34", "29", "-14,7%"],
          ["Tempo médio", "4,2 d", "3,8 d", "-9,5%"],
        ],
      };

      return {
        conversationId: activeConversationId,
        simulated: true,
        answer:
          "[Resposta demonstrativa — sem conexão real com o Databricks]\n\n" +
          "Abaixo está uma prévia do formato tabular que será usado para apresentar retornos estruturados do Genie:",
        table: demoTable,
      };
    }

    if (normalized.includes("erro")) {
      throw new GenieClientError(
        "Simulação de erro: não foi possível concluir a consulta. Tente novamente ou inicie uma nova conversa.",
        503
      );
    }

    return {
      conversationId: activeConversationId,
      simulated: true,
      answer:
        "[Resposta demonstrativa — sem conexão real com o Databricks]\n\n" +
        `Recebi sua pergunta: "${question}".\n\n` +
        "Nesta primeira versão do visual Genie Chat, nenhuma consulta real é enviada para fora do Power BI. " +
        "Experimente perguntar por \"planos em atraso\", \"tabela resumo\" ou \"erro\" para testar os diferentes estados da interface.",
    };
  }
}

/**
 * Esqueleto pronto para a integração futura com um backend corporativo autorizado.
 *
 * IMPORTANTE SOBRE SEGURANÇA:
 * - Não armazene nem receba tokens pessoais do Databricks neste visual.
 * - A autenticação (OAuth do usuário / Entra ID ou Service Principal no servidor)
 *   deve ocorrer exclusivamente no backend corporativo autorizado.
 */
export interface CorporateBackendOptions {
  /** URL HTTPS do backend corporativo autorizado (sem token embutido). */
  endpointUrl: string;
  /** Tempo máximo de espera em milissegundos (ex.: 180000 para 3 min). */
  timeoutMs?: number;
}

export class CorporateBackendGenieTransport implements GenieTransport {
  public readonly isDemoMode = false;
  private readonly endpointUrl: string;
  private readonly timeoutMs: number;

  constructor(options: CorporateBackendOptions) {
    this.endpointUrl = options.endpointUrl;
    this.timeoutMs = options.timeoutMs ?? 180000;
  }

  public async sendQuestion(
    question: string,
    conversationId: string | null,
    externalSignal?: AbortSignal
  ): Promise<GenieResponse> {
    if (!this.endpointUrl || !this.endpointUrl.startsWith("https://")) {
      throw new GenieClientError(
        "Endpoint corporativo HTTPS não configurado para integração com o Databricks Genie."
      );
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), this.timeoutMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onExternalAbort);

    try {
      const response = await fetch(this.endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        // Sessão / cookies HttpOnly ou OAuth SSO gerenciados pelo ambiente corporativo.
        credentials: "include",
        body: JSON.stringify({
          question,
          conversation_id: conversationId || undefined,
        }),
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        throw new GenieClientError(
          "Acesso não autorizado ao serviço de dados. Verifique sua sessão corporativa.",
          response.status
        );
      }
      if (response.status === 409) {
        throw new GenieClientError(
          "Já existe uma pergunta sendo processada nesta conversa. Aguarde a conclusão.",
          409
        );
      }
      if (response.status === 429) {
        throw new GenieClientError(
          "Limite temporário de consultas atingido. Tente novamente em instantes.",
          429
        );
      }
      if (!response.ok) {
        throw new GenieClientError(
          `Erro ao consultar o assistente de dados (HTTP ${response.status}).`,
          response.status
        );
      }

      const payload = (await response.json()) as {
        conversation_id?: string;
        answer?: string;
        table?: ChatTableData;
      };

      return {
        conversationId: payload.conversation_id || conversationId || "",
        answer: payload.answer || "Nenhuma resposta textual retornada pelo serviço.",
        table: payload.table,
        simulated: false,
      };
    } catch (error) {
      if (error instanceof GenieClientError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new GenieClientError(
          "A consulta demorou mais que o esperado ou foi cancelada."
        );
      }
      throw new GenieClientError(
        "Falha de rede ao se comunicar com o backend corporativo de dados."
      );
    } finally {
      window.clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Fábrica ativa do visual.
 * Na versão 1.0 retorna sempre o transporte demonstrativo.
 */
export function createGenieClient(): GenieTransport {
  return new DemoGenieTransport();
}
