# Radar: fundos, taxas e simulação de venda

## O fluxo da v0.5
1. Use `GET /fundos/busca?nome=Maxi%20Renda&tipo=FII` ou pesquise MXRF11. A CVM é a fonte para nome, CNPJ, tipo e situação. Tickers vêm de documentos verificados à parte; o catálogo começa por MXRF11.
2. Selecione o CNPJ/classificação. `GET /ativos/MXRF11` une o cadastro CVM ao relatório do ativo. A [gestora](https://www.xpasset.com.br/fundos/maxi-renda/) e o [relatório de outubro de 2026 publicado no Fundos.NET](https://fnet.bmfbovespa.com.br/fnet/publico/downloadDocumento?cod=0&cod_neg=MXRF11&id=1399950&tipo_comunicado=relatorio_gerencial_relatorios#page=2) identificam MXRF11, CNPJ 97.521.225/0001-25 e taxa de administração divulgada de 0,90% a.a. É uma despesa do fundo, não descontada da venda novamente. Não supor taxa de resgate: resgate não é a venda secundária demonstrada aqui. Taxas de outros fundos continuam não verificadas.
3. `POST /simulacoes/venda-fii` simula **venda em bolsa por pessoa física residente**, para o ticker verificado. Use valor bruto, custo total das cotas vendidas ajustado pelos eventos aplicáveis e despesas da venda. A página pública orienta a usar dados fictícios e não exige CPF, identidade de corretora ou credenciais.

Exemplo: venda de R$ 11.000, custo de R$ 10.000, sem despesas. O ganho isolado é R$ 1.000 e o IR bruto estimado é R$ 200. Não é imposto final a pagar: ficam de fora prejuízos a compensar, outras operações do mês, retenção na fonte, eventos e situações especiais. Resgate, amortização e rendimento são fluxos distintos e não são simulados. Fontes: [Receita Federal](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/pagamento/renda-variavel/fundos-de-investimento-no-brasil) e [Lei 8.668, art. 18](https://www.planalto.gov.br/ccivil_03/leis/l8668.htm#art18).

## Reforma tributária: o que mudou no contexto desta POC

- A [LC 214 compilada](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm) distingue enquadramento do fundo (art. 26), serviços de gestão/administração em regime específico (arts. 182 e 207) e créditos de IBS/CBS nas aquisições do fundo (art. 209). Uma taxa divulgada não permite estimar variação de despesas ou repasse da reforma ao cotista.
- O [Decreto 13.194, de 2/12/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13194.htm) e a Resolução CGIBS nº 23 atualizaram os regulamentos, conforme [comunicado da Fazenda e do CGIBS](https://www.cgibs.gov.br/mf-e-cgibs-aperfeicoam-regulamentos-da-cbs-e-do-ibs-para-ampliar-seguranca-juridica). Entre os pontos relevantes, o decreto trata da análise por classe de cotas para fins tributários e da opção de determinados FII/Fiagro pelo regime regular da CBS. Isso não prova uma opção do MXRF11 nem altera a fórmula de IR usada no exemplo. Vigência e aplicação precisam ser verificadas por dispositivo e operação.
- O [projeto oficial da Receita](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) permanece como referência do futuro adaptador de **IBS/CBS/IS do regime regular**. A calculadora espera uma operação com os campos fiscais necessários. Não é motor de IR, não recebe ticker para determinar imposto e não é usada no simulador de venda de cotas. O retorno explicita IBS/CBS como não calculado, não como alíquota zero nem isenção.

## Próximo desenho do agente

1. Resolver intenção: venda, rendimento, amortização, resgate ou custo do fundo. Confirmar o ativo e o tipo de operação antes de calcular; pedir o custo se faltar.
2. Usar ferramentas separadas: catálogo CVM, informes do ativo com referência datada, motor de IR determinístico e busca documental de IBS/CBS. Conservar precedência de normas sobre informes e notícias.
3. Ligar a calculadora oficial apenas quando houver operação comprovadamente do regime regular e os dados fiscais exigidos pela API. Usar fixtures sintéticas no teste. Não fazer simulações de repasse de taxa sem dados e premissas explícitos.
