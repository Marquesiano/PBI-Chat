# Assistente de Dados — Genie One (Azure Databricks)

Aplicação web leve em **Python + Flask** (sem framework no front-end) que permite a gestores e usuários de negócio conversar em português com o **Genie One do Azure Databricks**, hospedada **fora do Databricks**.

## Arquitetura

```text
Navegador (HTML/CSS/JS puro)
        │  HTTPS + X-App-Password (ou Microsoft Entra ID)
        ▼
Backend Proxy (Flask + gunicorn, timeout ≥ 700s)
        │  OAuth M2M (service principal via Databricks SDK)
        ▼
Azure Databricks Genie One API
  - POST /api/2.0/genie/one/responses (SSE)
  - GET  /api/2.0/genie/one/conversations/{conversation_id}/responses/{response_id} (polling de recuperação)
```

As credenciais (`DATABRICKS_CLIENT_SECRET`) e os tokens OAuth **nunca** são enviados ao navegador.

---

## Pré-requisitos que o Admin do Databricks deve garantir

Antes de iniciar a aplicação, solicite ao administrador do Databricks:

1. **Service Principal** criada no workspace com **OAuth secret** (`client_id` e `client_secret`).
2. **Entitlement de acesso ao workspace** e **acesso ao Genie habilitado** para essa service principal.
3. Permissão **`CAN USE`** em um **SQL Warehouse**.
4. Permissão **`SELECT`** somente nas tabelas que os gestores devem consultar — por exemplo:
   - `lakehouse.raw_soc.maestro_sia`
   - `lakehouse.raw_soc.maestro_ocorrencia`
   - `lakehouse.gente_gestao.headcount`

> **Importante (governança):** todos os usuários desta aplicação enxergam os dados com as permissões da **service principal**. Conceda acesso estritamente às tabelas e schemas necessários.

---

## Variáveis de Ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DATABRICKS_HOST` | Sim | URL do workspace (ex.: `https://adb-1815876797726647.7.azuredatabricks.net`) |
| `DATABRICKS_TOKEN` | Condicional | Token de acesso (PAT) para uso direto/testes; quando definido, tem prioridade sobre OAuth M2M |
| `DATABRICKS_CLIENT_ID` | Condicional | Application ID (client_id) da service principal (usado quando `DATABRICKS_TOKEN` não estiver definido) |
| `DATABRICKS_CLIENT_SECRET` | Condicional | OAuth secret da service principal (usado quando `DATABRICKS_TOKEN` não estiver definido) |
| `DATABRICKS_WAREHOUSE_ID` | Não | ID do SQL Warehouse (enviado no body quando preenchido) |
| `APP_PASSWORD` | Recomendada | Senha compartilhada validada no cabeçalho `X-App-Password` em tempo constante |
| `PORT` | Não | Porta HTTP do servidor (padrão: `8000`) |

---

## Como rodar localmente

1. Crie e ative um ambiente virtual Python 3.11+:
   ```bash
   python -m venv .venv
   # Windows (PowerShell): .venv\Scripts\Activate.ps1
   # Linux/macOS: source .venv/bin/activate
   ```
2. Instale as dependências:
   ```bash
   pip install -r requirements.txt
   ```
3. Configure as variáveis de ambiente (opção A com token, ou opção B com OAuth M2M da service principal):
   ```powershell
   # Opção A (teste rápido com token no PowerShell):
   $env:DATABRICKS_HOST="https://adb-1815876797726647.7.azuredatabricks.net"
   $env:DATABRICKS_TOKEN="<seu-token>"
   python app.py
   ```
   ```bash
   # Opção B (produção / OAuth M2M):
   export DATABRICKS_HOST="https://adb-1815876797726647.7.azuredatabricks.net"
   export DATABRICKS_CLIENT_ID="<seu-client-id>"
   export DATABRICKS_CLIENT_SECRET="<seu-client-secret>"
   export APP_PASSWORD="<senha-compartilhada>"
   export PORT="8000"
   python app.py
   ```
4. Acesse **http://localhost:8000** no navegador.

---

## Como publicar no Azure App Service (com Microsoft Entra ID)

### 1. Subir a aplicação
- Crie um **Azure App Service (Linux — Python 3.12)**.
- Em **Configuração → Variáveis de Ambiente**, cadastre:
  - `DATABRICKS_HOST`
  - `DATABRICKS_CLIENT_ID`
  - `DATABRICKS_CLIENT_SECRET`
  - `DATABRICKS_WAREHOUSE_ID` (se aplicável)
  - `APP_PASSWORD` (opcional se usar Entra ID)
- Em **Configuração → Geral → Comando de inicialização**, defina:
  ```bash
  gunicorn --bind 0.0.0.0:8000 --workers 2 --threads 4 --timeout 720 --keep-alive 75 app:app
  ```
  > O timeout de `720` segundos é essencial porque respostas do Genie One podem levar 1–2 minutos (ou mais em consultas complexas).
- Opcionalmente, publique usando o `Dockerfile` incluído neste repositório.

### 2. Ativar login corporativo (Microsoft Entra ID)
1. No portal do Azure, abra o App Service → **Autenticação**.
2. Clique em **Adicionar provedor de identidade** → **Microsoft**.
3. Crie ou selecione o registro de aplicativo da empresa, restringindo ao **locatário atual** (single-tenant).
4. Em **Configuração não autenticada**, selecione **HTTP 302 Redirecionar para login**.
5. Quando o Entra ID (Easy Auth) está ativo, o Azure define `WEBSITE_AUTH_ENABLED=True` e injeta automaticamente o cabeçalho `X-MS-CLIENT-PRINCIPAL-NAME` em cada requisição autenticada. O `app.py` só confia nesses cabeçalhos quando `WEBSITE_AUTH_ENABLED=True` (ou `TRUST_ENTRA_HEADERS=true`), evitando falsificação de cabeçalho fora do Azure App Service.

---

## Troubleshooting

- **HTTP 401 / 403 (Não autorizado / Sem permissão):**
  - Se o aviso for de **senha de acesso**, confirme o valor de `APP_PASSWORD`.
  - Se vier do Databricks, verifique se `DATABRICKS_CLIENT_ID` e `DATABRICKS_CLIENT_SECRET` estão corretos e não expiraram, se a service principal tem entitlement de workspace, acesso ao Genie habilitado, `CAN USE` no SQL warehouse e `SELECT` nas tabelas consultadas.
- **HTTP 409 (Conflito):**
  - O Genie One aceita apenas **1 pergunta por vez por conversa**. Aguarde a resposta em andamento terminar ou clique em **Nova conversa**.
- **HTTP 429 (Limite de requisições):**
  - O rate limit do workspace Databricks foi atingido. Aguarde alguns segundos e reenvie.
- **Erro de rede ou timeout:**
  - Confirme se o servidor onde a aplicação roda tem saída HTTPS (porta 443) liberada para `adb-1815876797726647.7.azuredatabricks.net` (regras de firewall, proxy corporativo ou IP access list do Databricks).
  - Garanta que o `gunicorn` está com `--timeout 720` e que proxies intermediários não encerram conexões SSE ociosas cedo demais.
- **Privacidade:**
  - A aplicação não grava perguntas nem respostas em logs de texto puro.
