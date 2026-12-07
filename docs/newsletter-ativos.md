# Newsletter de ativos

A newsletter é uma página, não uma mailing list. A API monta a edição a partir de dados verificados em domínios oficiais aprovados. Nenhum aviso é buscado em tempo real no caminho da API. A interface consulta o informe mensal da CVM separadamente.

- **KNCR11:** rendimento do [aviso da Kinea](https://www.kinea.com.br/wp-content/uploads/2026/12/KNCR_Aviso-aos-Cotistas_11-2026.pdf#page=1), conferido na linha do ticker e do ISIN da cota; competência, data-base e pagamento são campos distintos.
- **MXRF11 e HGLG11:** [XP Asset](https://www.xpasset.com.br/fundos/maxi-renda/) e [Pátria](https://realestate.patria.com/tijolo/hglg11/documentos/) para informações da gestora. Não manter data ou valor de provento sem um novo aviso verificável em origem aprovada.
- **Patrimônio e cotistas:** [informe mensal da CVM](https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal); são dados mensais, não cotações.

## Próxima automação

Validar permissão e domínio final antes de habilitar coleta. Usar lista de destinos revisados, sem seguir redirecionamentos externos. Normalizar por ticker, ISIN, CNPJ, documento e revisão; registrar publicação, competência, data-base e pagamento separadamente. Testar vários tickers e amortizações no mesmo PDF e nunca procurar valores em páginas por suposição. Em falha de fonte, indicar que não há aviso confirmado no recorte, sem inferir que não haverá pagamento. Não publicar links intermediários ou destinos não revisados. Qualquer alerta ficaria na tela, sem e-mails automáticos.
