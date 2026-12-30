import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import JSZip from 'jszip';

const MAX_QUESTION_BYTES = 25_000;
const USER_TIMEZONE = 'America/Sao_Paulo';
const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 600_000;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const ERROR_MESSAGES_PT: Record<number, string> = {
  401: 'Não autorizado. Verifique a senha de acesso ou as credenciais da service principal no Databricks.',
  403: 'Sem permissão para acessar o Genie One ou as tabelas solicitadas. Peça ao admin do Databricks para revisar os privilégios da service principal.',
  409: 'Já existe uma pergunta sendo processada nesta conversa. Aguarde a resposta atual terminar antes de enviar outra.',
  429: 'O limite de requisições do workspace foi atingido. Aguarde alguns instantes e tente novamente.',
};

const BUNDLE_FILES = [
  'app.py',
  'requirements.txt',
  'Dockerfile',
  '.env.example',
  'README.md',
  'templates/index.html',
];

function getDatabricksHost(): string {
  const raw = (process.env.DATABRICKS_HOST || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || !parsed.host) return '';
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

function isDatabricksConfigured(): boolean {
  const host = getDatabricksHost();
  const token = (process.env.DATABRICKS_TOKEN || '').trim();
  const clientId = (process.env.DATABRICKS_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DATABRICKS_CLIENT_SECRET || '').trim();
  return Boolean(host && (token || (clientId && clientSecret)));
}

function getEntraUser(req: Request): string | null {
  const trustEntra =
    (process.env.WEBSITE_AUTH_ENABLED || '').trim().toLowerCase() === 'true' ||
    (process.env.TRUST_ENTRA_HEADERS || '').trim().toLowerCase() === 'true';
  if (!trustEntra) return null;
  const principalName = String(req.headers['x-ms-client-principal-name'] || '').trim();
  const principalId = String(req.headers['x-ms-client-principal-id'] || '').trim();
  return principalName || principalId || null;
}

function safeComparePassword(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function requireAccess(req: Request, res: Response): boolean {
  if (getEntraUser(req)) return true;
  const expected = process.env.APP_PASSWORD || '';
  if (!expected) return true;
  const provided = String(req.headers['x-app-password'] || '');
  if (!provided || !safeComparePassword(provided, expected)) {
    res.status(401).json({
      error: 'Senha de acesso inválida ou não informada.',
      code: 'APP_AUTH_REQUIRED',
    });
    return false;
  }
  return true;
}

function friendlyHttpError(status: number): string {
  if (ERROR_MESSAGES_PT[status]) return ERROR_MESSAGES_PT[status];
  if (status === 400) return 'A requisição enviada ao Genie One foi recusada (dados inválidos).';
  if (status === 404) return 'Conversa ou resposta não encontrada no Databricks Genie One.';
  if (status >= 500 && status < 600) {
    return 'O serviço Genie One está temporariamente indisponível. Tente novamente em instantes.';
  }
  return `Erro ao consultar o Genie One (HTTP ${status}).`;
}

function extractFinalAnswer(responseObj: Record<string, unknown> | null | undefined): string {
  if (!responseObj || !Array.isArray(responseObj.output)) return '';
  const parts: string[] = [];
  for (const item of responseObj.output) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.phase !== 'final_answer' || !Array.isArray(rec.content)) continue;
    for (const block of rec.content) {
      if (block && typeof block === 'object' && typeof (block as Record<string, unknown>).text === 'string') {
        const txt = String((block as Record<string, unknown>).text).trim();
        if (txt) parts.push(txt);
      }
    }
  }
  return parts.join('\n\n');
}

function extractErrorDetail(responseObj: Record<string, unknown> | null | undefined): string {
  if (!responseObj) return '';
  const err = responseObj.error;
  if (err && typeof err === 'object') {
    const eRec = err as Record<string, unknown>;
    if (typeof eRec.message === 'string' && eRec.message.trim()) return eRec.message.trim();
    if (typeof eRec.code === 'string' && eRec.code.trim()) return eRec.code.trim();
  } else if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  const inc = responseObj.incomplete_details;
  if (inc && typeof inc === 'object' && typeof (inc as Record<string, unknown>).reason === 'string') {
    const reason = String((inc as Record<string, unknown>).reason).trim();
    if (reason) return `Motivo informado: ${reason}.`;
  }
  return '';
}

async function fetchDatabricksOAuthToken(host: string): Promise<string> {
  const directToken = (process.env.DATABRICKS_TOKEN || '').trim();
  if (directToken) {
    return directToken;
  }

  const clientId = (process.env.DATABRICKS_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DATABRICKS_CLIENT_SECRET || '').trim();
  const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');

  const resp = await fetch(`${host}/oidc/v1/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'all-apis',
    }).toString(),
  });

  if (!resp.ok) {
    throw new Error(`OAuth token request failed with status ${resp.status}`);
  }
  const data = (await resp.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('OAuth token missing in response');
  }
  return data.access_token;
}

function sendSse(res: Response, eventName: string, payload: Record<string, unknown>): void {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntilTerminal(
  res: Response,
  host: string,
  conversationId: string,
  responseId: string,
  deadlineMs: number
): Promise<void> {
  const pollUrl = `${host}/api/2.0/genie/one/conversations/${conversationId}/responses/${responseId}`;
  while (Date.now() < deadlineMs && !res.writableEnded) {
    await sleep(POLL_INTERVAL_MS);
    try {
      const token = await fetchDatabricksOAuthToken(host);
      const pollResp = await fetch(pollUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!pollResp.ok) {
        if ([401, 403, 404, 409, 429].includes(pollResp.status)) {
          sendSse(res, 'error', {
            status: pollResp.status,
            message: friendlyHttpError(pollResp.status),
          });
          return;
        }
        continue;
      }
      const responseObj = (await pollResp.json()) as Record<string, unknown>;
      const status = String(responseObj.status || '');
      if (status === 'in_progress') {
        sendSse(res, 'status', {
          message: 'Analisando os dados... pode levar 1–2 minutos.',
        });
        continue;
      }
      if (status === 'completed') {
        const answer = extractFinalAnswer(responseObj);
        sendSse(res, 'completed', {
          conversation_id: String(responseObj.conversation_id || conversationId),
          response_id: String(responseObj.id || responseId),
          answer: answer || 'O Genie One concluiu a análise sem retornar texto final.',
        });
        return;
      }
      if (status === 'failed' || status === 'incomplete') {
        const detail = extractErrorDetail(responseObj);
        const base =
          status === 'failed'
            ? 'Não foi possível concluir a análise desta pergunta.'
            : 'A resposta foi interrompida antes de ser concluída.';
        sendSse(res, 'error', {
          status: 502,
          message: `${base} ${detail}`.trim(),
          conversation_id: String(responseObj.conversation_id || conversationId),
        });
        return;
      }
    } catch {
      sendSse(res, 'status', {
        message: 'Reconectando para recuperar a resposta do Genie One...',
      });
    }
  }
  sendSse(res, 'error', {
    status: 504,
    message:
      'Tempo limite esgotado aguardando a resposta do Genie One (10 minutos). Tente refazer a pergunta de forma mais objetiva.',
  });
}

export function attachGenieOneRoutes(app: Express, baseDir: string): void {
  const genieAppDir = path.resolve(baseDir, 'genie-one-app');
  const htmlPath = path.resolve(genieAppDir, 'templates', 'index.html');

  // Serve o front-end web Genie One em /genie-web
  app.get('/genie-web', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(htmlPath);
  });

  app.get('/api/config', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const ssoUser = getEntraUser(req);
    res.json({
      auth_required: Boolean(process.env.APP_PASSWORD) && !ssoUser,
      sso_user: ssoUser,
      configured: isDatabricksConfigured(),
      warehouse_configured: Boolean((process.env.DATABRICKS_WAREHOUSE_ID || '').trim()),
      bundle_download_available: true,
    });
  });

  app.get('/api/genie/download-package', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      for (const relPath of BUNDLE_FILES) {
        const resolved = path.resolve(genieAppDir, relPath);
        if (!resolved.startsWith(genieAppDir + path.sep)) continue;
        if (!fs.existsSync(resolved)) continue;
        const content = fs.readFileSync(resolved);
        zip.file(`genie-one-app/${relPath}`, content);
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="genie-one-flask.zip"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Não foi possível gerar o pacote para download.' });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!requireAccess(req, res)) return;

    if (!isDatabricksConfigured()) {
      res.status(503).json({
        error:
          'A integração com o Azure Databricks ainda não está configurada neste servidor. Defina DATABRICKS_HOST e DATABRICKS_TOKEN (ou DATABRICKS_CLIENT_ID e DATABRICKS_CLIENT_SECRET).',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawQuestion = typeof body.question === 'string' ? body.question.trim() : '';
    if (!rawQuestion) {
      res.status(400).json({ error: 'Digite uma pergunta antes de enviar.' });
      return;
    }
    if (Buffer.byteLength(rawQuestion, 'utf8') > MAX_QUESTION_BYTES) {
      res.status(413).json({
        error:
          'A pergunta ultrapassa o limite permitido de 25.000 bytes. Resuma o texto e tente novamente.',
      });
      return;
    }

    let conversationId: string | undefined;
    if (typeof body.conversation_id === 'string' && body.conversation_id.trim()) {
      const candidate = body.conversation_id.trim();
      if (!SAFE_ID_RE.test(candidate)) {
        res.status(400).json({ error: 'Identificador de conversa inválido.' });
        return;
      }
      conversationId = candidate;
    }

    const host = getDatabricksHost();
    const payload: Record<string, unknown> = {
      input: rawQuestion,
      user_timezone: USER_TIMEZONE,
    };
    if (conversationId) payload.conversation_id = conversationId;
    const warehouseId = (process.env.DATABRICKS_WAREHOUSE_ID || '').trim();
    if (warehouseId) payload.warehouse_id = warehouseId;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const deadlineMs = Date.now() + POLL_TIMEOUT_MS;
    let activeConvId = conversationId || '';
    let activeRespId = '';
    let receivedTerminal = false;

    sendSse(res, 'status', {
      message: 'Analisando os dados... pode levar 1–2 minutos.',
    });

    let token: string;
    try {
      token = await fetchDatabricksOAuthToken(host);
    } catch {
      sendSse(res, 'error', { status: 401, message: ERROR_MESSAGES_PT[401] });
      res.end();
      return;
    }

    try {
      const upstream = await fetch(`${host}/api/2.0/genie/one/responses`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(payload),
      });

      if (!upstream.ok || !upstream.body) {
        sendSse(res, 'error', {
          status: upstream.status,
          message: friendlyHttpError(upstream.status),
        });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          let dataStr = line.slice(5);
          if (dataStr.startsWith(' ')) dataStr = dataStr.slice(1);
          if (dataStr === '[DONE]') break;

          let eventObj: Record<string, unknown>;
          try {
            eventObj = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            continue;
          }

          const eventType = String(eventObj.type || '');
          const respObj =
            eventObj.response && typeof eventObj.response === 'object'
              ? (eventObj.response as Record<string, unknown>)
              : null;

          if (eventType === 'response.created' && respObj) {
            activeRespId = String(respObj.id || activeRespId);
            activeConvId = String(respObj.conversation_id || activeConvId);
            sendSse(res, 'created', {
              conversation_id: activeConvId,
              response_id: activeRespId,
            });
            continue;
          }

          if (eventType === 'response.completed' && respObj) {
            receivedTerminal = true;
            activeRespId = String(respObj.id || activeRespId);
            activeConvId = String(respObj.conversation_id || activeConvId);
            const answer = extractFinalAnswer(respObj);
            sendSse(res, 'completed', {
              conversation_id: activeConvId,
              response_id: activeRespId,
              answer: answer || 'O Genie One concluiu a análise sem retornar texto final.',
            });
            res.end();
            return;
          }

          if ((eventType === 'response.failed' || eventType === 'response.incomplete') && respObj) {
            receivedTerminal = true;
            activeConvId = String(respObj.conversation_id || activeConvId);
            const detail = extractErrorDetail(respObj);
            const base =
              eventType === 'response.failed'
                ? 'Não foi possível concluir a análise desta pergunta.'
                : 'A resposta foi interrompida antes de ser concluída.';
            sendSse(res, 'error', {
              status: 502,
              message: `${base} ${detail}`.trim(),
              conversation_id: activeConvId,
            });
            res.end();
            return;
          }

          if (eventType.includes('reasoning') || eventType.includes('thinking')) {
            sendSse(res, 'status', {
              message: 'Interpretando a pergunta e planejando a consulta...',
            });
          } else if (
            eventType.includes('tool') ||
            eventType.includes('query') ||
            eventType.includes('sql')
          ) {
            sendSse(res, 'status', {
              message: 'Consultando as tabelas no Databricks...',
            });
          } else if (eventType.includes('output_text')) {
            sendSse(res, 'status', {
              message: 'Consolidando a resposta...',
            });
          }
        }
      }
    } catch {
      if (activeConvId && activeRespId && Date.now() < deadlineMs) {
        sendSse(res, 'status', {
          message: 'A conexão oscilou. Recuperando a resposta em andamento...',
        });
        await pollUntilTerminal(res, host, activeConvId, activeRespId, deadlineMs);
        res.end();
        return;
      }
      sendSse(res, 'error', {
        status: 502,
        message:
          'Falha de rede ao se comunicar com o Azure Databricks. Verifique o acesso de saída ao workspace.',
      });
      res.end();
      return;
    }

    if (!receivedTerminal) {
      if (activeConvId && activeRespId) {
        sendSse(res, 'status', {
          message: 'Stream encerrado antes do término. Aguardando conclusão...',
        });
        await pollUntilTerminal(res, host, activeConvId, activeRespId, deadlineMs);
      } else {
        sendSse(res, 'error', {
          status: 502,
          message:
            'A conexão foi encerrada antes de o Genie One iniciar a resposta. Tente novamente.',
        });
      }
    }
    res.end();
  });

  app.get('/api/conversations', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireAccess(req, res)) return;
    if (!isDatabricksConfigured()) {
      res.status(503).json({ error: 'Databricks não configurado.' });
      return;
    }
    try {
      const host = getDatabricksHost();
      const token = await fetchDatabricksOAuthToken(host);
      const resp = await fetch(`${host}/api/2.0/genie/one/conversations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        res.status(resp.status).json({ error: friendlyHttpError(resp.status) });
        return;
      }
      res.json(await resp.json());
    } catch {
      res.status(502).json({ error: 'Falha de rede ao listar conversas.' });
    }
  });

  app.delete('/api/conversations/:conversationId', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireAccess(req, res)) return;
    const convId = String(req.params.conversationId || '');
    if (!SAFE_ID_RE.test(convId)) {
      res.status(400).json({ error: 'Identificador de conversa inválido.' });
      return;
    }
    if (!isDatabricksConfigured()) {
      res.status(503).json({ error: 'Databricks não configurado.' });
      return;
    }
    try {
      const host = getDatabricksHost();
      const token = await fetchDatabricksOAuthToken(host);
      const resp = await fetch(`${host}/api/2.0/genie/one/conversations/${convId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status !== 200 && resp.status !== 204) {
        res.status(resp.status).json({ error: friendlyHttpError(resp.status) });
        return;
      }
      res.json({ deleted: true });
    } catch {
      res.status(502).json({ error: 'Falha de rede ao encerrar conversa.' });
    }
  });
}
