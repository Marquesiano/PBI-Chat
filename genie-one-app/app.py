"""
Proxy web leve (Flask) para conversar com o Azure Databricks Genie One API.

Fluxo: Navegador -> Este backend (Flask + gunicorn) -> Databricks Genie One API
Credenciais e tokens OAuth M2M nunca são enviados ao navegador.
"""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
import time
from typing import Any, Generator
from urllib.parse import urlparse

import requests
from databricks.sdk import WorkspaceClient
from flask import Flask, Response, jsonify, render_template, request, stream_with_context

# Logging operacional mínimo — nunca registrar perguntas, respostas ou credenciais.
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("genie_one_proxy")

app = Flask(__name__)

# Limite confirmado pela API Genie One (em bytes UTF-8).
MAX_QUESTION_BYTES = 25_000
USER_TIMEZONE = "America/Sao_Paulo"
POLL_INTERVAL_SECONDS = 3.0
POLL_TIMEOUT_SECONDS = 600.0
STREAM_CONNECT_TIMEOUT = 30.0
STREAM_READ_TIMEOUT = 660.0

SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")

ERROR_MESSAGES_PT = {
    401: "Não autorizado. Verifique a senha de acesso ou as credenciais da service principal no Databricks.",
    403: "Sem permissão para acessar o Genie One ou as tabelas solicitadas. Peça ao admin do Databricks para revisar os privilégios da service principal.",
    409: "Já existe uma pergunta sendo processada nesta conversa. Aguarde a resposta atual terminar antes de enviar outra.",
    429: "O limite de requisições do workspace foi atingido. Aguarde alguns instantes e tente novamente.",
}


def _get_databricks_host() -> str:
    raw = os.environ.get("DATABRICKS_HOST", "").strip().rstrip("/")
    if not raw:
        return ""
    parsed = urlparse(raw)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("DATABRICKS_HOST deve ser uma URL https:// válida.")
    return f"{parsed.scheme}://{parsed.netloc}"


def _is_databricks_configured() -> bool:
    host = os.environ.get("DATABRICKS_HOST", "").strip()
    token = os.environ.get("DATABRICKS_TOKEN", "").strip()
    client_id = os.environ.get("DATABRICKS_CLIENT_ID", "").strip()
    client_secret = os.environ.get("DATABRICKS_CLIENT_SECRET", "").strip()
    return bool(host and (token or (client_id and client_secret)))


def _get_entra_user() -> str | None:
    """Detecta usuário autenticado apenas quando atrás do Azure App Service Authentication (Entra ID)."""
    trust_entra = (
        os.environ.get("WEBSITE_AUTH_ENABLED", "").strip().lower() == "true"
        or os.environ.get("TRUST_ENTRA_HEADERS", "").strip().lower() == "true"
    )
    if not trust_entra:
        return None
    principal_name = request.headers.get("X-MS-CLIENT-PRINCIPAL-NAME", "").strip()
    principal_id = request.headers.get("X-MS-CLIENT-PRINCIPAL-ID", "").strip()
    if principal_name:
        return principal_name
    if principal_id:
        return principal_id
    return None


def _is_app_password_valid() -> bool:
    expected = os.environ.get("APP_PASSWORD", "")
    if not expected:
        # Se APP_PASSWORD não estiver definida, libera acesso local/Entra ID.
        return True
    provided = request.headers.get("X-App-Password", "")
    if not provided:
        return False
    return hmac.compare_digest(
        provided.encode("utf-8"),
        expected.encode("utf-8"),
    )


def _require_access() -> tuple[Response, int] | None:
    """Valida proteção de acesso (Entra ID via cabeçalho ou APP_PASSWORD em tempo constante)."""
    if _get_entra_user():
        return None
    if not _is_app_password_valid():
        return (
            jsonify(
                {
                    "error": "Senha de acesso inválida ou não informada.",
                    "code": "APP_AUTH_REQUIRED",
                }
            ),
            401,
        )
    return None


def _get_auth_headers() -> dict[str, str]:
    """
    Obtém headers de autenticação via Databricks SDK.
    Se DATABRICKS_TOKEN existir, usa token pessoal/PAT; caso contrário, usa OAuth M2M (client_id/client_secret).
    Chamado a cada requisição para garantir renovação automática quando em OAuth M2M.
    """
    host = _get_databricks_host()
    token = os.environ.get("DATABRICKS_TOKEN", "").strip()
    if host and token:
        client = WorkspaceClient(host=host, token=token)
        auth_headers = client.config.authenticate()
        headers = dict(auth_headers or {})
        headers["Content-Type"] = "application/json"
        return headers

    client_id = os.environ.get("DATABRICKS_CLIENT_ID", "").strip()
    client_secret = os.environ.get("DATABRICKS_CLIENT_SECRET", "").strip()

    if not host or not client_id or not client_secret:
        raise RuntimeError(
            "Configure DATABRICKS_HOST com DATABRICKS_TOKEN ou com DATABRICKS_CLIENT_ID e DATABRICKS_CLIENT_SECRET."
        )

    client = WorkspaceClient(
        host=host,
        client_id=client_id,
        client_secret=client_secret,
    )
    auth_headers = client.config.authenticate()
    headers = dict(auth_headers or {})
    headers["Content-Type"] = "application/json"
    return headers


def _extract_final_answer(response_obj: dict[str, Any] | None) -> str:
    """Extrai o texto final em Markdown de response['output'] onde phase == 'final_answer'."""
    if not isinstance(response_obj, dict):
        return ""
    output_items = response_obj.get("output")
    if not isinstance(output_items, list):
        return ""

    parts: list[str] = []
    for item in output_items:
        if not isinstance(item, dict):
            continue
        if item.get("phase") != "final_answer":
            continue
        content = item.get("content")
        if not isinstance(content, list):
            continue
        for block in content:
            if isinstance(block, dict) and isinstance(block.get("text"), str):
                text = block["text"].strip()
                if text:
                    parts.append(text)
    return "\n\n".join(parts)


def _extract_error_detail(response_obj: dict[str, Any] | None) -> str:
    if not isinstance(response_obj, dict):
        return ""
    err = response_obj.get("error")
    if isinstance(err, dict):
        msg = err.get("message") or err.get("code")
        if isinstance(msg, str) and msg.strip():
            return msg.strip()
    elif isinstance(err, str) and err.strip():
        return err.strip()
    incomplete = response_obj.get("incomplete_details")
    if isinstance(incomplete, dict):
        reason = incomplete.get("reason")
        if isinstance(reason, str) and reason.strip():
            return f"Motivo informado: {reason.strip()}."
    return ""


def _friendly_http_error(status_code: int) -> str:
    if status_code in ERROR_MESSAGES_PT:
        return ERROR_MESSAGES_PT[status_code]
    if status_code == 400:
        return "A requisição enviada ao Genie One foi recusada (dados inválidos)."
    if status_code == 404:
        return "Conversa ou resposta não encontrada no Databricks Genie One."
    if 500 <= status_code < 600:
        return "O serviço Genie One está temporariamente indisponível. Tente novamente em instantes."
    return f"Erro ao consultar o Genie One (HTTP {status_code})."


def _sse_pack(event_name: str, payload: dict[str, Any]) -> str:
    return f"event: {event_name}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _poll_until_terminal(
    host: str,
    conversation_id: str,
    response_id: str,
    deadline: float,
) -> Generator[str, None, None]:
    """Recupera a resposta via polling caso o stream SSE caia antes do evento terminal."""
    poll_url = (
        f"{host}/api/2.0/genie/one/conversations/{conversation_id}/responses/{response_id}"
    )

    while time.monotonic() < deadline:
        time.sleep(POLL_INTERVAL_SECONDS)
        try:
            headers = _get_auth_headers()
            poll_resp = requests.get(
                poll_url,
                headers=headers,
                timeout=(STREAM_CONNECT_TIMEOUT, 60.0),
            )
        except requests.RequestException:
            yield _sse_pack(
                "status",
                {"message": "Reconectando para recuperar a resposta do Genie One..."},
            )
            continue

        if poll_resp.status_code != 200:
            logger.warning("Polling retornou HTTP %s", poll_resp.status_code)
            if poll_resp.status_code in (401, 403, 404, 409, 429):
                yield _sse_pack(
                    "error",
                    {
                        "status": poll_resp.status_code,
                        "message": _friendly_http_error(poll_resp.status_code),
                    },
                )
                return
            continue

        try:
            response_obj = poll_resp.json()
        except ValueError:
            continue

        status = response_obj.get("status")
        if status == "in_progress":
            yield _sse_pack(
                "status",
                {"message": "Analisando os dados... pode levar 1–2 minutos."},
            )
            continue

        if status == "completed":
            answer = _extract_final_answer(response_obj)
            yield _sse_pack(
                "completed",
                {
                    "conversation_id": response_obj.get("conversation_id") or conversation_id,
                    "response_id": response_obj.get("id") or response_id,
                    "answer": answer or "O Genie One concluiu a análise sem retornar texto final.",
                },
            )
            return

        if status in ("failed", "incomplete"):
            detail = _extract_error_detail(response_obj)
            base_msg = (
                "Não foi possível concluir a análise desta pergunta."
                if status == "failed"
                else "A resposta foi interrompida antes de ser concluída."
            )
            yield _sse_pack(
                "error",
                {
                    "status": 502,
                    "message": f"{base_msg} {detail}".strip(),
                    "conversation_id": response_obj.get("conversation_id") or conversation_id,
                },
            )
            return

    yield _sse_pack(
        "error",
        {
            "status": 504,
            "message": "Tempo limite esgotado aguardando a resposta do Genie One (10 minutos). Tente refazer a pergunta de forma mais objetiva.",
        },
    )


@app.after_request
def _add_security_headers(resp: Response) -> Response:
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/")
def index() -> str:
    return render_template("index.html")


@app.route("/health")
def health() -> Response:
    return jsonify({"status": "ok"})


@app.route("/api/config")
def api_config() -> Response:
    entra_user = _get_entra_user()
    app_password_set = bool(os.environ.get("APP_PASSWORD", ""))
    return jsonify(
        {
            "auth_required": app_password_set and not entra_user,
            "sso_user": entra_user,
            "configured": _is_databricks_configured(),
            "warehouse_configured": bool(os.environ.get("DATABRICKS_WAREHOUSE_ID", "").strip()),
        }
    )


@app.route("/api/chat", methods=["POST"])
def api_chat() -> Response | tuple[Response, int]:
    auth_error = _require_access()
    if auth_error:
        return auth_error

    if not _is_databricks_configured():
        return (
            jsonify(
                {
                    "error": "A integração com o Azure Databricks ainda não está configurada no servidor. Defina DATABRICKS_HOST e DATABRICKS_TOKEN (ou DATABRICKS_CLIENT_ID e DATABRICKS_CLIENT_SECRET)."
                }
            ),
            503,
        )

    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        return jsonify({"error": "Corpo da requisição inválido."}), 400

    question = body.get("question")
    if not isinstance(question, str) or not question.strip():
        return jsonify({"error": "Digite uma pergunta antes de enviar."}), 400

    question = question.strip()
    if len(question.encode("utf-8")) > MAX_QUESTION_BYTES:
        return (
            jsonify(
                {
                    "error": "A pergunta ultrapassa o limite permitido de 25.000 bytes. Resuma o texto e tente novamente."
                }
            ),
            413,
        )

    conversation_id = body.get("conversation_id")
    if conversation_id is not None:
        if not isinstance(conversation_id, str) or (
            conversation_id and not SAFE_ID_RE.match(conversation_id)
        ):
            return jsonify({"error": "Identificador de conversa inválido."}), 400
        conversation_id = conversation_id.strip() or None

    try:
        host = _get_databricks_host()
    except ValueError as exc:
        logger.error("Configuração inválida de DATABRICKS_HOST")
        return jsonify({"error": str(exc)}), 500

    payload: dict[str, Any] = {
        "input": question,
        "user_timezone": USER_TIMEZONE,
    }
    if conversation_id:
        payload["conversation_id"] = conversation_id

    warehouse_id = os.environ.get("DATABRICKS_WAREHOUSE_ID", "").strip()
    if warehouse_id:
        payload["warehouse_id"] = warehouse_id

    endpoint = f"{host}/api/2.0/genie/one/responses"

    def event_stream() -> Generator[str, None, None]:
        started = time.monotonic()
        deadline = started + POLL_TIMEOUT_SECONDS
        active_conv_id = conversation_id or ""
        active_resp_id = ""
        received_terminal = False

        yield _sse_pack(
            "status",
            {"message": "Analisando os dados... pode levar 1–2 minutos."},
        )

        try:
            headers = _get_auth_headers()
            headers["Accept"] = "text/event-stream"
        except Exception:
            logger.exception("Falha ao obter token OAuth M2M do Databricks")
            yield _sse_pack(
                "error",
                {
                    "status": 401,
                    "message": ERROR_MESSAGES_PT[401],
                },
            )
            return

        try:
            with requests.post(
                endpoint,
                headers=headers,
                json=payload,
                stream=True,
                timeout=(STREAM_CONNECT_TIMEOUT, STREAM_READ_TIMEOUT),
            ) as upstream:
                if upstream.status_code != 200:
                    logger.warning("Genie One retornou HTTP %s", upstream.status_code)
                    yield _sse_pack(
                        "error",
                        {
                            "status": upstream.status_code,
                            "message": _friendly_http_error(upstream.status_code),
                        },
                    )
                    return

                for raw_line in upstream.iter_lines(decode_unicode=True):
                    if raw_line is None:
                        continue
                    line = raw_line.strip()
                    if not line or not line.startswith("data:"):
                        continue

                    data_str = line[5:]
                    if data_str.startswith(" "):
                        data_str = data_str[1:]

                    if data_str == "[DONE]":
                        break

                    try:
                        event_obj = json.loads(data_str)
                    except ValueError:
                        continue

                    event_type = event_obj.get("type", "")
                    resp_obj = event_obj.get("response") if isinstance(event_obj.get("response"), dict) else None

                    if event_type == "response.created" and resp_obj:
                        active_resp_id = str(resp_obj.get("id") or active_resp_id)
                        active_conv_id = str(resp_obj.get("conversation_id") or active_conv_id)
                        yield _sse_pack(
                            "created",
                            {
                                "conversation_id": active_conv_id,
                                "response_id": active_resp_id,
                            },
                        )
                        continue

                    if event_type == "response.completed" and resp_obj:
                        received_terminal = True
                        active_resp_id = str(resp_obj.get("id") or active_resp_id)
                        active_conv_id = str(resp_obj.get("conversation_id") or active_conv_id)
                        answer = _extract_final_answer(resp_obj)
                        yield _sse_pack(
                            "completed",
                            {
                                "conversation_id": active_conv_id,
                                "response_id": active_resp_id,
                                "answer": answer or "O Genie One concluiu a análise sem retornar texto final.",
                            },
                        )
                        return

                    if event_type in ("response.failed", "response.incomplete") and resp_obj:
                        received_terminal = True
                        active_conv_id = str(resp_obj.get("conversation_id") or active_conv_id)
                        detail = _extract_error_detail(resp_obj)
                        base_msg = (
                            "Não foi possível concluir a análise desta pergunta."
                            if event_type == "response.failed"
                            else "A resposta foi interrompida antes de ser concluída."
                        )
                        yield _sse_pack(
                            "error",
                            {
                                "status": 502,
                                "message": f"{base_msg} {detail}".strip(),
                                "conversation_id": active_conv_id,
                            },
                        )
                        return

                    # Eventos intermediários: informa avanço genérico sem expor dados internos.
                    if "reasoning" in event_type or "thinking" in event_type:
                        yield _sse_pack(
                            "status",
                            {"message": "Interpretando a pergunta e planejando a consulta..."},
                        )
                    elif "tool" in event_type or "query" in event_type or "sql" in event_type:
                        yield _sse_pack(
                            "status",
                            {"message": "Consultando as tabelas no Databricks..."},
                        )
                    elif "output_text" in event_type:
                        yield _sse_pack(
                            "status",
                            {"message": "Consolidando a resposta..."},
                        )

        except requests.Timeout:
            logger.warning("Timeout no stream SSE do Genie One")
            if active_conv_id and active_resp_id and time.monotonic() < deadline:
                yield _sse_pack(
                    "status",
                    {"message": "Conexão em espera. Recuperando resposta via polling..."},
                )
                yield from _poll_until_terminal(host, active_conv_id, active_resp_id, deadline)
                return
            yield _sse_pack(
                "error",
                {
                    "status": 504,
                    "message": "Tempo limite esgotado aguardando o Genie One. Tente novamente.",
                },
            )
            return
        except requests.RequestException:
            logger.warning("Falha de rede durante stream SSE do Genie One")
            if active_conv_id and active_resp_id and time.monotonic() < deadline:
                yield _sse_pack(
                    "status",
                    {"message": "A conexão oscilou. Recuperando a resposta em andamento..."},
                )
                yield from _poll_until_terminal(host, active_conv_id, active_resp_id, deadline)
                return
            yield _sse_pack(
                "error",
                {
                    "status": 502,
                    "message": "Falha de rede ao se comunicar com o Azure Databricks. Verifique o acesso de saída ao workspace.",
                },
            )
            return

        # Stream terminou sem evento terminal -> recuperar via polling.
        if not received_terminal:
            if active_conv_id and active_resp_id:
                yield _sse_pack(
                    "status",
                    {"message": "Stream encerrado antes do término. Aguardando conclusão..."},
                )
                yield from _poll_until_terminal(host, active_conv_id, active_resp_id, deadline)
            else:
                yield _sse_pack(
                    "error",
                    {
                        "status": 502,
                        "message": "A conexão foi encerrada antes de o Genie One iniciar a resposta. Tente novamente.",
                    },
                )

    return Response(
        stream_with_context(event_stream()),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-store, no-transform",
            "X-Accel-Buffering": "no",
        },
    )


@app.route("/api/conversations", methods=["GET"])
def api_list_conversations() -> Response | tuple[Response, int]:
    auth_error = _require_access()
    if auth_error:
        return auth_error
    if not _is_databricks_configured():
        return jsonify({"error": "Databricks não configurado."}), 503

    try:
        host = _get_databricks_host()
        headers = _get_auth_headers()
        resp = requests.get(
            f"{host}/api/2.0/genie/one/conversations",
            headers=headers,
            timeout=30,
        )
        if resp.status_code != 200:
            return jsonify({"error": _friendly_http_error(resp.status_code)}), resp.status_code
        return jsonify(resp.json())
    except requests.RequestException:
        return jsonify({"error": "Falha de rede ao listar conversas."}), 502


@app.route("/api/conversations/<conversation_id>", methods=["DELETE"])
def api_delete_conversation(conversation_id: str) -> Response | tuple[Response, int]:
    auth_error = _require_access()
    if auth_error:
        return auth_error
    if not SAFE_ID_RE.match(conversation_id):
        return jsonify({"error": "Identificador de conversa inválido."}), 400
    if not _is_databricks_configured():
        return jsonify({"error": "Databricks não configurado."}), 503

    try:
        host = _get_databricks_host()
        headers = _get_auth_headers()
        resp = requests.delete(
            f"{host}/api/2.0/genie/one/conversations/{conversation_id}",
            headers=headers,
            timeout=30,
        )
        if resp.status_code not in (200, 204):
            return jsonify({"error": _friendly_http_error(resp.status_code)}), resp.status_code
        return jsonify({"deleted": True})
    except requests.RequestException:
        return jsonify({"error": "Falha de rede ao encerrar conversa."}), 502


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)
