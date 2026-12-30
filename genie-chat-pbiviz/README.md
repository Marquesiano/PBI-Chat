# Genie Chat — Visual Personalizado para Power BI

Visual personalizado `.pbiviz` desenvolvido com o SDK oficial do Microsoft Power BI (`powerbi-visuals-api` + `powerbi-visuals-tools`).

Nesta versão **1.0.0**, o visual opera com **respostas demonstrativas (simuladas)**, sem necessidade de campos de dados obrigatórios, sem backend externo e **sem qualquer token ou credencial embutida**.

---

## Como importar no Power BI Desktop

1. Abra seu relatório no **Power BI Desktop**.
2. No painel **Visualizações**, clique nos três pontos (`...`) → **Obter mais visuais** → **Importar um visual de um arquivo**.
3. Selecione o arquivo compilado **`dist/genieChatA9F4E2C1B8D74F63902E5C11A4D8B301.1.0.2.0.pbiviz`**.
4. Confirme o aviso de importação local.
5. O ícone **Genie Chat** aparecerá na lista de visuais. Clique nele para adicionar ao canvas e redimensione livremente.

---

## Estrutura do projeto

- `pbiviz.json` — Manifesto oficial do visual Power BI (`Genie Chat`, versão `1.0.0.0`).
- `capabilities.json` — Capacidades do visual (sem campos obrigatórios e sem privilégio de rede externa na v1).
- `package.json` — Apenas `powerbi-visuals-api`, `powerbi-visuals-tools` e `typescript`.
- `src/types.ts` — Contratos TypeScript (`ChatMessage`, `ChatTableData`, `GenieResponse`, `GenieTransport`).
- `src/genieClient.ts` — **Ponto exato de integração futura com o Databricks Genie.**
- `src/visual.ts` — Interface de chat (`IVisual`) usando apenas APIs seguras de DOM (`textContent` / `createElement`, sem `innerHTML`).
- `style/visual.less` — Estilo minimalista em tema claro, cantos arredondados e responsivo ao viewport do Power BI.
- `assets/icon.png` — Ícone 20×20 px do visual.

---

## Onde será feita a integração futura com o Databricks Genie

Abra **`src/genieClient.ts`**:

- **`DemoGenieTransport`** (ativo na v1): gera respostas demonstrativas em português (incluindo prévia de tabela e simulação de erro).
- **`CorporateBackendGenieTransport`** (esqueleto pronto para v2): envia perguntas para um **backend corporativo HTTPS autorizado**, mantendo `conversation_id`, timeout e tratamento de erros HTTP (`401`, `403`, `409`, `429`).
- **`createGenieClient()`**: função fábrica onde você troca o transporte demonstrativo pelo transporte corporativo quando a infraestrutura estiver aprovada.

### Limitações e segurança para a integração real

- **Não coloque tokens pessoais (PAT) nem `client_secret` dentro do `.pbiviz`**, pois qualquer usuário do relatório pode inspecionar o código do visual.
- Para conectar ao Databricks Genie em produção, é necessário um **backend corporativo autorizado** (ex.: Azure App Service / API interna com Microsoft Entra ID / OAuth por usuário) e liberar o domínio em `privileges` (`WebAccess`) no `capabilities.json`.
- A política de CORS do backend deverá autorizar o sandbox de visuais do Power BI conforme a documentação oficial da Microsoft.

---

## Como recompilar o `.pbiviz`

```bash
npm install
npm run package
```

O arquivo compilado será gerado na pasta `dist/`.
