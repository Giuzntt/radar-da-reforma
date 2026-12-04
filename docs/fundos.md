# Fundos e a reforma do consumo

O endpoint `GET /fundos/{cnpj}/reforma` consulta o [cadastro público da CVM](https://dados.cvm.gov.br/dataset/fi-cad) pelo CNPJ do fundo ou da classe. Reproduz no resultado apenas o nome público, CNPJ, tipo, situação e vínculo com o fundo quando disponível. Distinga os registros de fundo e de classe mesmo se compartilharem um CNPJ. O arquivo oficial é consultado sob demanda e tem cache em memória por seis horas; a resposta informa data de coleta e o Last-Modified quando a CVM o fornece. O repositório não inclui o ZIP cadastral.

Exemplo de teste: `GET /fundos/12005956000165/reforma` (Kinea Renda Imobiliária, sem recomendação).

## Como interpretar

| Perspectiva | O que a API informa | O que o cadastro não prova |
|---|---|---|
| Fundo/classe | Tipo registrado. Art. 26 da LC 214/2025 e alterações da LC 227/2026 preveem hipóteses específicas, inclusive para imóveis em FII/Fiagro e liquidação antecipada de recebíveis em FIDC e outros fundos. | Natureza da operação, requisitos legais, composição de cotistas, regime aplicável ou vigência de uma regra no caso concreto. |
| Prestador | Arts. 182, 207 e 208: gestão/administração de recursos são serviços financeiros no regime específico; serviços não financeiros prestados ao fundo seguem a regra geral ou a diferenciada quando aplicável. | O tributo de uma operação não identificada. |
| Cotista | Art. 209: restrição de créditos do IBS/CBS nas compras do fundo, com exceção para o próprio fundo sujeito ao regime regular, nos termos da lei. | IR, valor líquido, impacto de rentabilidade ou obrigação individual. |

Fontes: [LC 214 compilada](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm), [LC 227/2026](https://planalto.gov.br/ccivil_03/leis/lcp/lcp227.htm), [regulamento da CBS, Decreto 12.955](https://legis.senado.gov.br/norma/43106091/publicacao/43105497) e [regulamento do IBS, Resolução CGIBS nº 6](https://www.cgibs.gov.br/upload/arquivos/202604/30084927-res-cgibs-n-6-30-abr-2026-regulamenta-o-ibs.pdf#page=103).

## Calculadora da Receita: fronteira da integração

A [calculadora oficial](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) expõe `POST /regime-geral` para cálculos por operação. O Radar referencia esse projeto e identifica quando seus dados são insuficientes para usá-lo; ainda não executa Java, não envia payloads e não reaproveita código da Receita. Mesmo para um fundo que seja contribuinte no regime regular, só faz sentido simular uma operação específica depois de conferir seu enquadramento e fornecer os campos fiscais exigidos. Um CNPJ não substitui esses dados. Não encaminhar uma consulta de gestão/administração sob regime específico à calculadora de regime regular.

Testes: CNPJ inválido, CNPJ ausente, cadastro indisponível, fundo/classe com mesmo CNPJ, exclusão de campos pessoais e recusa de calcular sem dados de operação. O serviço não usa tokens.
