# Carteira e IBS/CBS no Radar

Na aba **Carteira**, selecione um fundo da busca ou informe o identificador público.
Adicione até oito ativos; informe o aporte inicial, o reforço mensal e o prazo comum.
O principal é a soma dos aportes, sem pressupor rendimento, desconto de imposto ou compra.
O Tesouro continua com projeção bruta; o simulador de venda de MXRF11 continua estimando IR separadamente.

## O que vai ao motor RTC

A opção avançada é um cenário educacional de **serviço não financeiro faturado à parte, no regime regular**. Informe a sua base única por linha; não se trata de percentual sobre o investimento nem de cobrança mensal. A classificação, município, data e alíquotas hipotéticas devem ser informados pelo usuário. Nenhuma classificação fiscal é deduzida de ticker, nome ou divulgação de taxa. Se não houver operação compatível, o Radar não exibe IBS/CBS como zero calculado.

O [texto compilado da LC 214](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm) prevê limites de incidência e exceções (arts. 6 e 26). Gestão/administração é serviço financeiro com regime específico (arts. 182, 207 e 211) e não entra nesta calculadora; o art. 208 trata separadamente dos serviços não financeiros prestados aos fundos. Isso não é apuração de tributos do fundo nem definição do IR do cotista.

O Radar faz um POST de servidor para servidor ao [fork do motor RTC](https://github.com/Giuzntt/calculadora-rtc-regime-regular), em `/api/calculadora/regime-geral`. A instância hospedada é distinta do domínio oficial da Receita. O operador pode configurar `RTC_CARTEIRA_ENGINE_URL` para outra instância equivalente. Somente parâmetros fiscais hipotéticos são enviados; os nomes dos ativos, o principal e o reforço não saem do Radar. O motor retorna IBS/CBS por item; o Radar apenas soma os resultados aceitos. Não há fallback para o snapshot de educação nem reaproveitamento de um cálculo com base diferente.

Se o motor não responder, rejeitar parâmetros ou retornar itens/bases incompatíveis, os aportes continuam disponíveis e o imposto fica indisponível. O exemplo educativo fixo continua separado em **Calculadora IBS/CBS**.
