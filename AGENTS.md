# Radar da Reforma

API demonstrativa sobre IBS/CBS em serviços financeiros. Leia docs/estrategia-rag.md e os testes antes de editar. Use somente fontes oficiais públicas e preserve a origem de cada nota.

- Execute python -m pytest -q. A suíte deve funcionar sem credenciais nem chamadas externas.
- Não trate matéria institucional ou FAQ como norma. Não confunda publicação, vigência e produção de efeitos. Não atribua datas sem fonte oficial suficiente.
- Mantenha o contrato de POST /perguntar e recuse perguntas que não possam ser sustentadas pelo corpus. Não produza aconselhamento tributário individual.
- Não adicione chaves, tokens, .env, dados internos ou segredos a commits, exemplos, mensagens, logs ou frontend. A demo pública atual não usa chave nem modelo pago.
- Próximo incremento: ampliar o conjunto de avaliação, comparar o baseline com busca híbrida e, só depois, testar um gerador com citações. Não faça deploy ou push sem pedido explícito.
