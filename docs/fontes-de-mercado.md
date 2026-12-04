# Fontes de mercado e limites

| Cobertura | Fonte primária | Uso no Radar |
|---|---|---|
| Cadastro de fundos e classes | [CVM](https://dados.cvm.gov.br/dataset/fi-cad) | Já integrado em `/fundos/busca` e `/fundos/{cnpj}/reforma`. |
| Administradores de carteiras PJ | [CVM](https://dados.cvm.gov.br/dataset/adm_cart-cad) | `/carteiras/administradores?nome=XP%20Vista`. Nome, CNPJ, situação e categoria pública; não há posições ou dados de contato de clientes. |
| Taxa e preço de referência de títulos públicos | [Tesouro Transparente](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto) | `/tesouro/titulos`. Recorte versionado do último dia de referência encontrado no arquivo. |
| Composição de fundos e informes de FII | [CDA](https://dados.cvm.gov.br/dataset/fi-doc-cda) e [Informe Mensal FII](https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal) | Referências oficiais; não há ingestão desses dois conjuntos nesta versão. |
| Dados e cotações da bolsa | [Hub de Dados Públicos B3](https://www.b3.com.br/pt_br/dados/hub-de-dados-publicos/) | Consulta manual. O Hub veda coleta automatizada; não chamamos endpoints internos nem coletamos séries dele. [UP2DATA](https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/up2data/central-de-ajuda/servico-e-arquivos.htm) é um serviço distinto, sujeito a acesso e licença. |

## Atualizar o Tesouro

A origem de `tesouro_snapshot.json` é o CSV oficial [Taxas dos Títulos Ofertados pelo Tesouro Direto](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1), atribuído à Secretaria do Tesouro Nacional e licenciado sob a [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). O recorte de dados mantém a ODbL; isso não altera a licença do código. O histórico integral continua na fonte.

Rode `python scripts/atualizar_tesouro.py` e publique o snapshot gerado. Também aceita `--csv` para um arquivo oficial completo já baixado. O CSV é volumoso, por isso a API não o baixa em cada visita. A data-base não é a data da coleta nem confirmação de disponibilidade para compra. “Taxa de compra manhã” de papel indexado pode representar apenas o componente adicional ao indexador. A POC não permite comprar/vender títulos.

## Escopo

`/fontes` distingue integrações de simples referências. Não existe uma fonte única consumida pelo Radar para todos os investimentos, e o cadastro de administradores não lista a carteira individual de cada cliente. Nenhuma chave, login de corretora ou posição pessoal é usada.
