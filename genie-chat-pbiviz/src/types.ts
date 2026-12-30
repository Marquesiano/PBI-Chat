export type MessageRole = "user" | "assistant" | "error";

export interface ChatTableData {
  columns: string[];
  rows: string[][];
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  table?: ChatTableData;
  timestamp: string;
  simulated?: boolean;
}

export interface GenieResponse {
  conversationId: string;
  answer: string;
  table?: ChatTableData;
  simulated: boolean;
}

export class GenieClientError extends Error {
  public readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "GenieClientError";
    this.statusCode = statusCode;
  }
}

export interface GenieTransport {
  readonly isDemoMode: boolean;
  sendQuestion(
    question: string,
    conversationId: string | null,
    signal?: AbortSignal
  ): Promise<GenieResponse>;
}
