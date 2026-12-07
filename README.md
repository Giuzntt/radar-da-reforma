# Radar da Reforma

POC de consulta à reforma tributária do consumo (IBS/CBS), com foco em serviços financeiros. Mostra a fonte ou explica quando não encontrou evidência suficiente. Não é aconselhamento fiscal. Não envie dados pessoais.

- `POST /perguntar`: pergunta pública, com `data_referencia` opcional.
- `GET /fundos/{cnpj}/reforma`: cadastro CVM + leitura documental da reforma. [Escopo e fontes](docs/fundos.md).
- `GET /painel`: interface **Radar**, com agenda, estado previsto do pregão e carteira ilustrativa; `/` abre essa tela.
- `GET /newsletter/{ticker}` e `GET /api/newsletter/{ticker}`: boletim e dados de rendimentos de FIIs cobertos. [Fontes e plano de ingestão](docs/newsletter-ativos.md).
- `GET /demo`: busca por nome, seleção e simulação de venda do MXRF11.
- `GET /docs`: Swagger; inclui `GET /fundos/busca`, `GET /ativos/{ticker}` e `POST /simulacoes/venda-fii`.
- `GET /fundos/{cnpj}/historico`: [gráfico de valor patrimonial por cota](docs/historico.md), com data do informe CVM.
- `POST /carteiras/simulacao`: [aporte inicial e mensal por ativo, com cenário RTC separado](docs/carteira.md).
- `POST /rtc/regime-geral/demo`: [exemplo de IBS/CBS com a calculadora oficial](docs/rtc.md). Separado do IR de FII.
- `GET /tesouro/titulos`: recorte datado do Tesouro Transparente.
- `GET /carteiras/administradores`: cadastro público de administradores PJ pela CVM.
- [Fontes de mercado e limites](docs/fontes-de-mercado.md).
- [Fontes, taxas, limites da simulação e contexto da reforma](docs/simulador.md).
- `GET /health`: versão e tamanho do corpus.
- [Estratégia RAG, contexto e avaliações](docs/estrategia-rag.md).

**Demo publicada:** [Radar da Reforma](https://radar-da-reforma-sigma.vercel.app/demo).

## Executar

Python 3.12, num ambiente virtual:

    python -m pip install -r requirements-dev.txt
    python -m pytest -q
    python avalia_busca.py
    python -m uvicorn app:app --reload

Exemplo: `{"pergunta":"Onde a lei fala de serviços financeiros?"}`.
A v0.3 combina BM25 e aliases temáticos, sem embeddings. O corpus inicial tem quatro notas verificadas e datadas, com links para Planalto, Fazenda e Receita. Não há modelo externo, credenciais ou dados internos de empregador. A consulta de fundos busca o arquivo público da CVM, sem enviar o CNPJ consultado à CVM. Swagger carrega seus arquivos de interface pela CDN externa padrão. A Vercel detecta FastAPI pela configuração da raiz.

## Interface

O novo **Radar** usa Tailwind, os componentes shadcn/Radix do projeto e TanStack React Table para filtros, ordenação e seleção. A carteira de exemplo mostra valores sintéticos, não cotações. A aba Catálogo consulta `GET /fundos/catalogo-fiis` de verdade; IDs públicos selecionados entram no simulador de carteira já existente. A simulação e os links antigos em `/demo` continuam válidos.

- `GET /radar/eventos`: curadoria inicial, com o índice de documentos do HGLG11 da Pátria e exemplos marcados como simulados; não é monitor de notícias ao vivo.
- `GET /radar/pregao`: estimativa da sessão regular baseada no ofício 055/2026 e no calendário de dezembro de 2026 da B3, no fuso de São Paulo. A interface consulta o estado a cada minuto. Fora da janela validada, retorna indisponível. Não detecta prorrogações, suspensões, eventos intradiários ou after-market.

Para empacotar manualmente na Vercel, inclua `painel.html`, `painel_mercado.py`, `newsletter.html`, `newsletter.py`, `fontes_aprovadas.py`, `radar.svg`, o CSS compilado e `painel.js` (ou `painel.js.gz` gerado com `gzip -n -9 -c painel.js > painel.js.gz`) junto dos arquivos existentes.


Na aba **Carteira**, **Casos de uso** abre três carteiras fictícias e editáveis: começar com FIIs, reforçar a carteira ou calcular IBS/CBS de um serviço não financeiro separado. No caso 3, revise o curso fictício e confirme o regime regular antes de clicar em **Simular cenário**. Aportes e tributos aparecem separados; não há cadastro ou armazenamento de dados de clientes.


A demo pública usa Tailwind CSS compilado localmente (sem CDN), componentes shadcn/ui sobre Radix e React Hook Form na pesquisa. O **Chat do Radar** consulta `POST /perguntar` em português, mostra as fontes usadas e sinaliza quando o recorte não sustenta uma resposta. O histórico é apenas da sessão na página; não há envio a um modelo externo nem aconselhamento tributário individual. O banner usa React, Lottie e Motion; fundos e projeções usam ApexCharts com fallback legível. As animações respeitam a preferência de movimento reduzido. Para reconstruir os assets:

    npm ci
    npm run build

O CSS compilado `demo.css` é versionado. O bundle `enhancements.js` é gerado pelo build; a versão publicada empacota o bundle em gzip, sem exigir Node em runtime. O ApexCharts está fixado na [versão 3.54.1 (MIT)](https://github.com/apexcharts/apexcharts.js/blob/v3.54.1/LICENSE). Dados da CVM e do Tesouro não são cotações intradiárias. A seção brapi informa data/hora do provedor quando houver, sem prometer tempo real.

## Busca rápida e educação financeira

- `GET /fundos/catalogo-fiis`: lista de FIIs em funcionamento normal no [cadastro aberto da CVM](https://dados.cvm.gov.br/dataset/fi-cad), filtrável por nome, CNPJ ou ticker verificado. Cadastro não confirma listagem em bolsa; tickers sem fonte ficam ausentes.
- `GET /fundos/sugestoes?q=MXR`: sugere MXRF11 pelo catálogo verificado, sem depender de um download da CVM. Outros termos consultam os nomes públicos da base CVM e não inferem ticker.
- `POST /tesouro/simulacao`: projeção bruta de aporte inicial e reforços mensais, com taxa anual **hipotética informada**; não usa a cotação como previsão nem apura tributos.
- `GET /como-usar`: guia da pesquisa, da projeção e da calculadora IBS/CBS do fork.
- `GET /fontes/publicacoes`: [coleta limitada de metadados públicos](docs/coleta-publica.md), com fonte e data.

- `GET /mercado/fiis/{ticker}`: janela de histórico diário, cotação quando autorizada e indicadores para MXRF11/HGLG11, com origens e falhas separadas. Ver [brapi para FIIs](docs/brapi-fiis.md). Não coloque `BRAPI_TOKEN` no frontend ou no Git.
