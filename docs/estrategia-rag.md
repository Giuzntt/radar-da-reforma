# Estratégia de RAG: recorte e avaliação

## Escopo
Perguntas informativas sobre IBS/CBS e serviços financeiros. Excluir aconselhamento tributário, IR de investimentos, cálculos individuais e dados pessoais. O corpus é deliberadamente pequeno e datado; a resposta não é parecer fiscal.

## Investigação e precedência
1. Texto compilado da LC 214/2025: arts. 181 e 182 começam o recorte; inventariar dispositivos aplicáveis e alterações da LC 227/2026 antes de ampliar.
2. Regulamentos e atos conjuntos: conferir no portal de legislação da Receita/CGIBS e registrar versão oficial, publicação e efeitos. O anúncio da Fazenda de dezembro de 2026 descreve mudanças propostas; não usar uma notícia como prova de efeito jurídico.
3. FAQ do Ministério da Fazenda e guia da Receita: material explicativo, nunca prevalece sobre norma. Recusar datas específicas sem coletar a disposição temporal pertinente.

## Ingestão e busca
Capturar parágrafos e incisos com vínculo ao artigo; registrar tipo de fonte, versão, data de coleta, referência, e, somente se comprovadas, datas separadas de vigência e aplicação. Resolução exata de artigos antes da busca. Esta versão combina interseção lexical com categorias temáticas e retorna evidência curada e paráfrases, não usa embeddings nem LLM. Não filtrar fontes relevantes de data desconhecida como se fossem inaplicáveis; marcar a lacuna.

## Próximo incremento, antes do agente
Rotular relevância por pergunta, medir recall@3 e precisão das citações; comparar busca textual com busca híbrida (BM25 + embeddings e fusão por ranking). Registrar versão do corpus e resultados em separado da geração. Em seguida, testar geração com citações e recusa, sem enviar dados reais. Conferir respostas em períodos diferentes contra textos publicados e não entrar em produção com chamadas pagas anônimas. Manter chave apenas no ambiente do servidor, nunca no Git, frontend ou logs.

## Verificação da v0.2
12 cenários de API: artigo/relevância, conceitos, transição, ausência de cobertura, vigência sem evidência, cálculo fora do escopo e entrada adversarial sem acesso a segredos. Health e Swagger verificados à parte. A suíte não valida toda a legislação nem o futuro agente generativo.
