# Mercado de FIIs pela brapi.dev

`GET /mercado/fiis/{ticker}` complementa o cadastro e informes oficiais da CVM com três consultas documentadas à **brapi.dev**, um provedor externo, não uma API direta da B3. Nesta POC só `MXRF11` e `HGLG11` entram no catálogo.

| Parte | Origem | Campos públicos |
|---|---|---|
| Cotação | `/api/v2/stocks/quote?symbols=...` | `regularMarketPrice` → `preco_brl` em reais; `regularMarketTime` → `data_hora_provedor` ISO com fuso. Só mostra BRL com horário fornecido. |
| Histórico | [`/api/v2/fii/historical?symbols=...`](https://brapi.dev/docs/fiis/historico), janela de 45 dias | `date` → `data`, `close` → `fechamento_brl`, em ordem cronológica. `ultimo_fechamento` é o último ponto real recebido, não uma cotação atual. O gráfico usa fechamento não ajustado; não é apropriado para calcular retorno com rendimento ou desdobramento. |
| Indicadores | [`/api/v2/fii/indicators?symbols=...`](https://brapi.dev/docs/fiis/indicadores) | `asOfDate` → `data_referencia`, `priceToNav` → `p_vp`, `dividendYield12m` × 100 → `dividend_yield_12m_pct` (percentual, não fração), `equity` → `patrimonio_liquido_brl`. Métricas com data de referência do provedor, não estimativas futuras do Radar. |

`fontes` separa estado, URL, código HTTP se conhecido, instante de coleta, instante da requisição informado pelo provedor quando presente e se há cache desatualizado. `atualizado_em` do envelope é a coleta mais recente, não o horário de uma cotação. Indicador ausente vira nulo; fonte indisponível não bloqueia as demais.

## Verificação inicial sem token (endpoint de cotação legado) em 04/12/2026

| Ticker | Cotação | Histórico de 45 dias | Indicadores |
|---|---|---|---|
| MXRF11 | HTTP 401 `MISSING_TOKEN` | HTTP 200, 31 pontos no teste, último fechamento em 03/12/2026 | HTTP 200, `asOfDate` 01/10/2026 |
| HGLG11 | HTTP 401 `MISSING_TOKEN` | HTTP 200, 31 pontos no teste, último fechamento em 03/12/2026 | HTTP 200, `asOfDate` 01/10/2026 |

No teste sem chave, a cotação simples não estava liberada para esses FIIs. Não é substituída pelo preço dos indicadores: a interface pode mostrar **último fechamento** com data separada. A [documentação oficial de FIIs do provedor](https://brapi.dev/docs/fiis) prevê apenas os tickers de demonstração MXRF11/HGLG11 sem token para as rotas avançadas. **A disponibilidade, recência e acesso dependem da rota e do plano**; não há garantia de tempo real ou SLA. Uma checagem posterior recebeu HTTP 429 no endpoint de indicadores; o histórico continuou disponível. O Radar não tenta contornar a limitação.

## Cotação em lote para validação com ações

`GET /mercado/acoes/cotacoes?symbols=PETR4,VALE3` faz uma única requisição à operação `getStockQuotes`, em `/api/v2/stocks/quote`, conforme [OpenAPI](https://brapi.dev/openapi.json) e [dicionário](https://brapi.dev/api/v2/dictionary). Normaliza `results[].data`; não transforma nulos em zero. Não amplia, nesta entrega, o catálogo de ações da interface. Cada plano pode limitar o número de tickers por chamada. O Radar não refaz automaticamente em chamadas individuais para contornar limites.

## Credenciais, carga e limites

- `BRAPI_TOKEN` é opcional e lido só no servidor; quando configurado pelo operador, é enviado como `Authorization: Bearer` exclusivamente ao host fixo `brapi.dev`. Não use no navegador, URL, log, commit ou exemplos. A POC não cria conta nem contrata plano.
- Três resultados têm cache e tratamento de erro separados (15 min para cotação, 30 min para histórico, 6 h para indicadores, por instância). Uma rotina por componente/ticker evita chamadas duplicadas concorrentes na mesma instância. Falhas de autorização aguardam 15 min antes de nova tentativa; limites aguardam pelo menos 15 min ou o prazo maior de `Retry-After`; outras falhas, 2 min. A cache HTTP no navegador tem validade curta. Instâncias servidorless distintas ainda têm caches independentes.
- Requisições de leitura sem redirecionar, com timeout de conexão/leitura, tamanho máximo de 512 KiB e série com no máximo 45 sessões exibidas. Não há armazenamento de respostas integrais, dado de cotista ou contato de administrador retornado pelo provedor. Uso/redistribuição em escala e produtos comerciais devem respeitar [condições, recência e limites da brapi](https://brapi.dev/faq/posso-usar-a-brapi-para-construir-um-app-comercial-ou-para-minha-empresa) e seus provedores.

### Exibição pública desabilitada por padrão

Os [termos de uso da brapi.dev](https://brapi.dev/legal/terms-of-use) têm condições para exibir, redistribuir ou encapsular seus dados em outra API. O teste local e o preview restrito são separados da produção pública. Em produção Vercel, a nova rota responde 403 **antes de consultar a brapi**, a menos que o operador defina `BRAPI_PUBLIC_DISPLAY_ALLOWED=1` após confirmar permissão aplicável do fornecedor, o plano e as licenças. Não habilite o sinalizador só porque um endpoint de demonstração respondeu sem token. Para preview mantenha proteção de implantação e não compartilhe um link que a contorne.
