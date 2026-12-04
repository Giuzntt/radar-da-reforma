# Metadados de publicações de fontes abertas

O Radar extrai do HTML de catálogos oficiais o título do conjunto, o endereço e a última atualização declarada. A rota `GET /fontes/publicacoes` entrega uma captura datada, sem consultar os portais a cada visita. `atualizado_em` é a data declarada pelo catálogo (nula se não for possível interpretar), e `coletado_em` é a hora em que o coletor leu o HTML. Nenhuma das duas deve ser interpretada como data-base, nova regra tributária, atualização de titularidade ou cotação em tempo real.

## Fontes e licença

- [CVM, Informe Mensal Estruturado de FII](https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal), acessado pelo [Portal de Dados Abertos da CVM](https://dados.cvm.gov.br/); [termos do portal](https://dados.cvm.gov.br/about) e [robots.txt](https://dados.cvm.gov.br/robots.txt).
- [Tesouro Transparente, Taxas dos Títulos Ofertados](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto), [robots.txt](https://www.tesourotransparente.gov.br/robots.txt).
- Os dois catálogos informam [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); o JSON retém a atribuição e URL de cada origem. O Radar não reproduz HTML, artigos integrais, arquivos de posições, dados particulares ou tarifas de licenciamento.

## Atualização reproduzível

```sh
python coleta_publica.py --atualizar
python -m pytest -q test_coleta_publica.py
```

A execução visita somente duas URLs constantes: antes de ler cada página, consulta e verifica o arquivo de regras da origem, observa o atraso (mínimo de 10 s na CVM) e não segue redirecionamentos. Não usa cookies, login, contorna bloqueios, aceita URLs de visitantes nem repete tentativas automaticamente. Cada resposta tem limite de tempo e tamanho. Se uma fonte não responder ou não permitir a leitura, o processo falha sem sobrescrever a última captura íntegra. Não programe várias execuções concorrentes. Para um piloto, uma atualização explícita por dia útil basta; não há rotina automática habilitada. Reveja condições dos portais antes de ampliar a coleta. B3 e Google Finance não fazem parte dessa integração.
