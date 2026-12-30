"use strict";

import powerbi from "powerbi-visuals-api";
import "./../style/visual.less";
import { createGenieClient } from "./genieClient";
import { ChatMessage, ChatTableData, GenieClientError, GenieTransport } from "./types";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;

const SVG_NS = "http://www.w3.org/2000/svg";

const EXAMPLE_PROMPTS: string[] = [
  "Quantos planos de ação em atraso a Dir de Riscos tem em 2026?",
  "Mostre uma tabela resumo comparando o mês anterior e atual",
];

function createSvgIcon(paths: string[], size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function formatNowTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function uid(): string {
  const bytes = new Uint8Array(4);
  window.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return "m-" + Date.now().toString(36) + "-" + hex;
}

export class Visual implements IVisual {
  private readonly target: HTMLElement;
  private readonly genieClient: GenieTransport;

  private readonly rootEl: HTMLDivElement;
  private readonly messagesScrollEl: HTMLDivElement;
  private readonly messagesInnerEl: HTMLDivElement;
  private readonly inputEl: HTMLTextAreaElement;
  private readonly sendBtnEl: HTMLButtonElement;
  private readonly newChatBtnEl: HTMLButtonElement;
  private readonly statusNoteEl: HTMLSpanElement;

  private messages: ChatMessage[] = [];
  private conversationId: string | null = null;
  private isLoading = false;
  private activeAbortController: AbortController | null = null;
  private loadingEl: HTMLDivElement | null = null;

  constructor(options: VisualConstructorOptions) {
    this.target = options.element;
    this.target.style.position = "relative";
    this.target.style.width = "100%";
    this.target.style.height = "100%";
    this.target.style.margin = "0";
    this.target.style.padding = "0";
    this.target.style.overflow = "hidden";
    this.genieClient = createGenieClient();

    // Limpa container inicial com segurança.
    while (this.target.firstChild) {
      this.target.removeChild(this.target.firstChild);
    }

    // Container raiz do visual
    this.rootEl = document.createElement("div");
    this.rootEl.className = "gc-root";

    // Header minimalista
    const headerEl = document.createElement("header");
    headerEl.className = "gc-header";

    const brandEl = document.createElement("div");
    brandEl.className = "gc-brand";

    const logoEl = document.createElement("div");
    logoEl.className = "gc-logo";
    logoEl.appendChild(
      createSvgIcon(
        ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
        15
      )
    );

    const titleWrapEl = document.createElement("div");
    titleWrapEl.className = "gc-title-wrap";

    const titleEl = document.createElement("div");
    titleEl.className = "gc-title";
    titleEl.textContent = "Genie Chat";

    const subtitleEl = document.createElement("div");
    subtitleEl.className = "gc-subtitle";
    subtitleEl.textContent = this.genieClient.isDemoMode
      ? "Modo demonstrativo"
      : "Conectado ao backend corporativo";

    titleWrapEl.appendChild(titleEl);
    titleWrapEl.appendChild(subtitleEl);
    brandEl.appendChild(logoEl);
    brandEl.appendChild(titleWrapEl);

    this.newChatBtnEl = document.createElement("button");
    this.newChatBtnEl.type = "button";
    this.newChatBtnEl.className = "gc-new-btn";
    this.newChatBtnEl.title = "Iniciar uma nova conversa";
    this.newChatBtnEl.appendChild(
      createSvgIcon(["M12 5v14", "M5 12h14"], 14)
    );
    const newChatLabel = document.createElement("span");
    newChatLabel.className = "gc-new-btn-label";
    newChatLabel.textContent = "Nova conversa";
    this.newChatBtnEl.appendChild(newChatLabel);
    this.newChatBtnEl.addEventListener("click", () => this.resetConversation());

    headerEl.appendChild(brandEl);
    headerEl.appendChild(this.newChatBtnEl);
    this.rootEl.appendChild(headerEl);

    // Aviso discreto do modo demonstrativo
    if (this.genieClient.isDemoMode) {
      const noticeEl = document.createElement("div");
      noticeEl.className = "gc-demo-notice";
      noticeEl.textContent =
        "Respostas simuladas para demonstração. Nenhuma conexão externa ou token é usado nesta versão.";
      this.rootEl.appendChild(noticeEl);
    }

    // Área de mensagens com rolagem automática
    this.messagesScrollEl = document.createElement("div");
    this.messagesScrollEl.className = "gc-scroll";
    this.messagesScrollEl.setAttribute("role", "log");
    this.messagesScrollEl.setAttribute("aria-live", "polite");

    this.messagesInnerEl = document.createElement("div");
    this.messagesInnerEl.className = "gc-messages";
    this.messagesScrollEl.appendChild(this.messagesInnerEl);
    this.rootEl.appendChild(this.messagesScrollEl);

    // Composer inferior
    const composerWrapEl = document.createElement("footer");
    composerWrapEl.className = "gc-composer-wrap";

    const formEl = document.createElement("form");
    formEl.className = "gc-composer";
    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      this.handleSend();
    });

    this.inputEl = document.createElement("textarea");
    this.inputEl.className = "gc-input";
    this.inputEl.rows = 1;
    this.inputEl.placeholder = "Digite sua pergunta...";
    this.inputEl.setAttribute("aria-label", "Digite sua pergunta");
    this.inputEl.addEventListener("input", () => {
      this.autoResizeInput();
      this.syncControls();
    });
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });

    this.sendBtnEl = document.createElement("button");
    this.sendBtnEl.type = "submit";
    this.sendBtnEl.className = "gc-send-btn";
    this.sendBtnEl.setAttribute("aria-label", "Enviar mensagem");
    this.sendBtnEl.appendChild(
      createSvgIcon(["M22 2L11 13", "M22 2l-7 20-4-9-9-4 20-7z"], 15)
    );
    const sendLabel = document.createElement("span");
    sendLabel.className = "gc-send-label";
    sendLabel.textContent = "Enviar";
    this.sendBtnEl.appendChild(sendLabel);

    formEl.appendChild(this.inputEl);
    formEl.appendChild(this.sendBtnEl);

    const footerMetaEl = document.createElement("div");
    footerMetaEl.className = "gc-footer-meta";

    const hintEl = document.createElement("span");
    hintEl.className = "gc-hint";
    hintEl.textContent = "Enter envia · Shift+Enter quebra linha";

    this.statusNoteEl = document.createElement("span");
    this.statusNoteEl.className = "gc-session-note";
    this.statusNoteEl.textContent = "Nova conversa";

    footerMetaEl.appendChild(hintEl);
    footerMetaEl.appendChild(this.statusNoteEl);

    composerWrapEl.appendChild(formEl);
    composerWrapEl.appendChild(footerMetaEl);
    this.rootEl.appendChild(composerWrapEl);

    this.target.appendChild(this.rootEl);

    this.renderWelcome();
    this.syncControls();
  }

  public update(options: VisualUpdateOptions): void {
    const width = options?.viewport?.width ?? 0;
    const height = options?.viewport?.height ?? 0;

    if (width > 0) {
      this.rootEl.style.width = `${Math.floor(width)}px`;
      this.rootEl.classList.toggle("gc-narrow", width < 380);
      this.rootEl.classList.toggle("gc-wide", width >= 720);
    }
    if (height > 0) {
      this.rootEl.style.height = `${Math.floor(height)}px`;
      this.rootEl.classList.toggle("gc-short", height < 320);
    }
  }

  public destroy(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  private autoResizeInput(): void {
    this.inputEl.style.height = "auto";
    const maxHeight = 112;
    this.inputEl.style.height = `${Math.min(this.inputEl.scrollHeight, maxHeight)}px`;
  }

  private syncControls(): void {
    const hasText = this.inputEl.value.trim().length > 0;
    this.inputEl.disabled = this.isLoading;
    this.sendBtnEl.disabled = this.isLoading || !hasText;
    this.newChatBtnEl.disabled = this.isLoading && this.messages.length === 0;
    this.statusNoteEl.textContent = this.conversationId
      ? "Conversa ativa na sessão"
      : "Nova conversa";
  }

  private scrollToBottom(): void {
    window.requestAnimationFrame(() => {
      this.messagesScrollEl.scrollTop = this.messagesScrollEl.scrollHeight;
    });
  }

  private clearMessagesDom(): void {
    while (this.messagesInnerEl.firstChild) {
      this.messagesInnerEl.removeChild(this.messagesInnerEl.firstChild);
    }
    this.loadingEl = null;
  }

  private renderWelcome(): void {
    this.clearMessagesDom();

    const welcomeEl = document.createElement("div");
    welcomeEl.className = "gc-welcome";

    const welcomeIcon = document.createElement("div");
    welcomeIcon.className = "gc-welcome-icon";
    welcomeIcon.appendChild(
      createSvgIcon(
        [
          "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z",
          "M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z",
        ],
        20
      )
    );

    const headingEl = document.createElement("h2");
    headingEl.className = "gc-welcome-title";
    headingEl.textContent = "Como posso ajudar com seus dados?";

    const descEl = document.createElement("p");
    descEl.className = "gc-welcome-desc";
    descEl.textContent =
      "Digite uma pergunta em português. O histórico é mantido durante esta sessão e você pode iniciar uma nova conversa quando quiser.";

    const examplesEl = document.createElement("div");
    examplesEl.className = "gc-examples";

    for (const prompt of EXAMPLE_PROMPTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gc-example-btn";
      btn.textContent = prompt;
      btn.addEventListener("click", () => {
        if (this.isLoading) return;
        this.inputEl.value = prompt;
        this.autoResizeInput();
        this.syncControls();
        this.handleSend();
      });
      examplesEl.appendChild(btn);
    }

    welcomeEl.appendChild(welcomeIcon);
    welcomeEl.appendChild(headingEl);
    welcomeEl.appendChild(descEl);
    welcomeEl.appendChild(examplesEl);
    this.messagesInnerEl.appendChild(welcomeEl);
  }

  private renderTable(table: ChatTableData): HTMLDivElement {
    const wrap = document.createElement("div");
    wrap.className = "gc-table-wrap";

    const tableEl = document.createElement("table");
    tableEl.className = "gc-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const col of table.columns) {
      const th = document.createElement("th");
      th.textContent = col;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    tableEl.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const rowValues of table.rows) {
      const tr = document.createElement("tr");
      for (const cellValue of rowValues) {
        const td = document.createElement("td");
        td.textContent = cellValue;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    tableEl.appendChild(tbody);
    wrap.appendChild(tableEl);
    return wrap;
  }

  private appendMessageDom(msg: ChatMessage): void {
    // Remove o card de boas-vindas ao adicionar a primeira mensagem.
    const existingWelcome = this.messagesInnerEl.querySelector(".gc-welcome");
    if (existingWelcome) {
      existingWelcome.remove();
    }

    const row = document.createElement("div");
    row.className = `gc-msg-row gc-msg-${msg.role}`;

    const bubble = document.createElement("div");
    bubble.className = "gc-bubble";

    const textEl = document.createElement("div");
    textEl.className = "gc-bubble-text";
    textEl.textContent = msg.text;
    bubble.appendChild(textEl);

    if (msg.table && msg.table.columns.length > 0) {
      bubble.appendChild(this.renderTable(msg.table));
    }

    const metaEl = document.createElement("div");
    metaEl.className = "gc-bubble-meta";

    const infoEl = document.createElement("span");
    if (msg.role === "user") {
      infoEl.textContent = `Você · ${msg.timestamp}`;
    } else if (msg.role === "error") {
      infoEl.textContent = `Aviso · ${msg.timestamp}`;
    } else {
      infoEl.textContent = msg.simulated
        ? `Genie Chat (Simulado) · ${msg.timestamp}`
        : `Genie Chat · ${msg.timestamp}`;
    }
    metaEl.appendChild(infoEl);

    if (msg.role === "assistant") {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "gc-copy-btn";
      copyBtn.textContent = "Copiar";
      copyBtn.addEventListener("click", () => {
        this.copyToClipboard(msg.text, copyBtn);
      });
      metaEl.appendChild(copyBtn);
    }

    bubble.appendChild(metaEl);
    row.appendChild(bubble);
    this.messagesInnerEl.appendChild(row);
    this.scrollToBottom();
  }

  private copyToClipboard(text: string, button: HTMLButtonElement): void {
    const done = () => {
      button.textContent = "Copiado";
      window.setTimeout(() => {
        button.textContent = "Copiar";
      }, 1600);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => {
        this.fallbackCopy(text);
        done();
      });
    } else {
      this.fallbackCopy(text);
      done();
    }
  }

  private fallbackCopy(text: string): void {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    try {
      document.execCommand("copy");
    } catch {
      // Ignora caso sandbox bloqueie copy legado.
    }
    document.body.removeChild(temp);
  }

  private showLoading(): void {
    this.hideLoading();

    const row = document.createElement("div");
    row.className = "gc-msg-row gc-msg-assistant";

    const bubble = document.createElement("div");
    bubble.className = "gc-bubble gc-loading-bubble";

    const dots = document.createElement("div");
    dots.className = "gc-dots";
    dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement("span");
      dots.appendChild(dot);
    }

    const label = document.createElement("span");
    label.className = "gc-loading-label";
    label.textContent = this.genieClient.isDemoMode
      ? "Gerando resposta demonstrativa..."
      : "Analisando os dados...";

    bubble.appendChild(dots);
    bubble.appendChild(label);
    row.appendChild(bubble);
    this.loadingEl = row;
    this.messagesInnerEl.appendChild(row);
    this.scrollToBottom();
  }

  private hideLoading(): void {
    if (this.loadingEl && this.loadingEl.parentNode) {
      this.loadingEl.parentNode.removeChild(this.loadingEl);
    }
    this.loadingEl = null;
  }

  private resetConversation(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.isLoading = false;
    this.messages = [];
    this.conversationId = null;
    this.hideLoading();
    this.renderWelcome();
    this.syncControls();
    this.inputEl.focus();
  }

  private async handleSend(): Promise<void> {
    const question = this.inputEl.value.trim();
    if (!question || this.isLoading) return;

    const userMsg: ChatMessage = {
      id: uid(),
      role: "user",
      text: question,
      timestamp: formatNowTime(),
    };

    this.messages.push(userMsg);
    this.appendMessageDom(userMsg);

    this.inputEl.value = "";
    this.autoResizeInput();
    this.isLoading = true;
    this.syncControls();
    this.showLoading();

    const controller = new AbortController();
    this.activeAbortController = controller;

    try {
      const result = await this.genieClient.sendQuestion(
        question,
        this.conversationId,
        controller.signal
      );

      this.conversationId = result.conversationId || this.conversationId;
      this.hideLoading();

      const assistantMsg: ChatMessage = {
        id: uid(),
        role: "assistant",
        text: result.answer,
        table: result.table,
        timestamp: formatNowTime(),
        simulated: result.simulated,
      };
      this.messages.push(assistantMsg);
      this.appendMessageDom(assistantMsg);
    } catch (error) {
      this.hideLoading();
      // Não exibe erro se foi cancelado pelo botão "Nova conversa" ou destroy().
      if (controller.signal.aborted && !this.isLoading) {
        return;
      }
      const messageText =
        error instanceof GenieClientError
          ? error.message
          : "Ocorreu um erro inesperado ao processar a pergunta.";

      const errMsg: ChatMessage = {
        id: uid(),
        role: "error",
        text: messageText,
        timestamp: formatNowTime(),
      };
      this.messages.push(errMsg);
      this.appendMessageDom(errMsg);
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
      this.isLoading = false;
      this.syncControls();
      this.inputEl.focus();
    }
  }
}
