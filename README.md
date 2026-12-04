# Radar da Reforma

POC de consulta à reforma tributária do consumo (IBS/CBS), com foco em serviços financeiros. Mostra a fonte ou explica quando não encontrou evidência suficiente. Não é aconselhamento fiscal. Não envie dados pessoais.

- `POST /perguntar`: pergunta pública, com `data_referencia` opcional.
- `GET /fundos/{cnpj}/reforma`: cadastro CVM + leitura documental da reforma. [Escopo e fontes](docs/fundos.md).
- `GET /docs`: demo pelo Swagger.
- `GET /health`: versão e tamanho do corpus.
- [Estratégia RAG, contexto e avaliações](docs/estrategia-rag.md).

**Demo publicada:** [Swagger](https://radar-da-reforma-sigma.vercel.app/docs).

## Executar

Python 3.12, num ambiente virtual:

    python -m pip install -r requirements-dev.txt
    python -m pytest -q
    python avalia_busca.py
    python -m uvicorn app:app --reload

Exemplo: `{"pergunta":"Onde a lei fala de serviços financeiros?"}`.
A v0.3 combina BM25 e aliases temáticos, sem embeddings. O corpus inicial tem quatro notas verificadas e datadas, com links para Planalto, Fazenda e Receita. Não há modelo externo, credenciais ou dados internos de empregador. A consulta de fundos busca o arquivo público da CVM, sem enviar o CNPJ consultado à CVM. Swagger carrega seus arquivos de interface pela CDN externa padrão. A Vercel detecta FastAPI pela configuração da raiz.
