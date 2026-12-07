# Próxima entrega: eventos de mercado no Radar

O painel já exibe a agenda e leva ativos ao simulador. Hoje o endpoint lista um documento oficial verificado e dois exemplos identificados como fictícios. Não interpreta os eventos automaticamente e não envia alertas externos.

## Primeira fatia do backend
1. **Capturar e versionar uma fonte autorizada.** Começar pela origem de divulgações de HGLG11, visível no [índice da gestora](https://realestate.patria.com/tijolo/hglg11/documentos/) e no [Fundos.NET](https://fnet.bmfbovespa.com.br/fnet/publico/downloadDocumento?id=1390465). Verificar método e condições de acesso antes de automatizar. Para companhias, [CVM/IPE](https://dados.cvm.gov.br/dataset/cia_aberta-doc-ipe) serve para replay: a atualização semanal do arquivo não é SLA de alerta intradiário.
2. **Normalizar com identidade e contexto.** Usar ID de origem e revisão e mapear ativo por identificador verificado, não pelo título do documento. Campos distintos para publicação, competência, prazo da ação (se existir), coleta, observação e URL. Ausência de prazo não significa “sem prazo”.
3. **Deduplicar e refletir revisões.** Reapresentação atualiza o mesmo evento, preservando histórico; triar por categoria e carteira fictícia selecionada. Falha de uma fonte deixa o último estado disponível, rotulado como desatualizado, e não bloqueia carteira ou simulação.
4. **Explicar com evidência.** Primeira versão sem LLM para timing ou números. Quando houver resumo de IA, limitar ao trecho citado, com validação de ticker, datas e valores; sem inferir causalidade de oscilação ou recomendar ordem. Alertas inicialmente só na tela, sem dados reais de clientes.

Aceite inicial: um documento oficial entra no replay com competência e URL; reprocessá-lo não duplica o item; atualização fica claramente identificada; fonte fora do ar não interrompe a simulação. Evoluir o status de pregão além de dezembro de 2026 só após validar nova grade/calendário ou licenciar um feed apropriado.
