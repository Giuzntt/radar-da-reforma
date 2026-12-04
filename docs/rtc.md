# Integração com a calculadora RTC da Receita Federal

O Radar chama **a calculadora oficial**, não reproduz as fórmulas. A demonstração é independente da simulação de venda de FII:

- **Rota do Radar:** `POST /rtc/regime-geral/demo`, sem corpo ou com `{}`.
- **Rota oficial de referência:** [`POST /servico/calculadora-consumo/api/calculadora/regime-geral`](https://piloto-cbs.tributos.gov.br/servico/calculadora-consumo/api/calculadora/regime-geral), no ambiente público piloto da Receita. A raiz do serviço também é documentada na [configuração da edição offline](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/354241487cc78173aa4836084b4a29c4da29d353/src/main/resources/application-offline.yml).
- **Operação sintética fixa:** serviço de educação em Porto Alegre em 10/03/2027, base de R$ 1.200, NBS 122011200, CST 200 e cClassTrib 200028, adaptado do [exemplo do projeto oficial](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/354241487cc78173aa4836084b4a29c4da29d353/docs/exemplos.md). As alíquotas nominais **hipotéticas** fornecidas são CBS 8,80%, IBS estadual 0,05% e IBS municipal 0,05%; não são uma previsão nem alíquotas oficiais para 2027.
- **Saída capturada e verificada:** em 04/12/2026, HTTP 200, motor `1.7.3-a286b4b3`, base `V0074`, cabeçalho `x-warning-dados-simulados: 6`, item `calculoSimulado: true`. O motor retornou CBS **R$ 42,24** e IBS **R$ 0,48** exatamente para essas premissas. Imposto Seletivo não apareceu no retorno, portanto fica nulo, não presumido como zero. A memória oficial e os totais aparecem separados no payload.

## Deploy do fork na Vercel

A produção do Radar usa, via `RTC_ENGINE_URL` no servidor, o [fork público](https://github.com/Giuzntt/calculadora-rtc-regime-regular), publicado como um container Java com SQLite somente leitura na Vercel. [Swagger do motor hospedado](https://calculadora-rtc-regime-regular-beta.vercel.app/api/swagger-ui/index.html). Ele é uma instância do código aberto reimplantada para a demonstração, **não** o domínio oficial da Receita. O endpoint do piloto oficial permanece como padrão quando o operador não configura outra instância, e o snapshot de contingência continua sendo identificado como tal. O fork foi verificado com o mesmo payload, motor 1.7.3, base V0074, CBS de R$ 42,24 e IBS de R$ 0,48.

## Modos e segurança

| `modo` | Significado |
| --- | --- |
| `motor_online` | Houve chamada HTTP bem-sucedida nesta requisição. |
| `cache_motor_online` | Resultado de chamada anterior ao motor, reaproveitado por até 15 minutos na mesma instância quente da função. |
| `snapshot_motor_oficial` | Reprodução do retorno HTTP real registrado em `rtc_snapshot.json`, identificada como não executada ao vivo. |

O JSON registra URL, data e hora, versões, revisão do exemplo e hash SHA-256 da serialização canônica da resposta; o hash detecta corrupção acidental, não é assinatura da Receita. Se faltarem motor e snapshot válido, a API responde 503 em vez de inventar resultado. Não há redirecionamentos nem repetições imediatas; falhas são desaceleradas por 60 segundos na mesma instância. Cache em memória não é cota global entre instâncias. A entrada pública não aceita campos adicionais, documentos, endereço de servidor ou parâmetros fiscais. Nenhum dado de cotista ou credencial é enviado à Receita.

**Limite fiscal:** simulador de IR de venda de cotas, resgate, amortização, rendimento, taxa de administração de fundo e serviços de regime específico não passam por esta rota. Para aceitar operações reais do regime regular em um futuro produto, validar antes o fato gerador, classificação, estabelecimento/localização, base e demais campos fiscais, e revisar tanto a regra quanto as quotas de uso do serviço. O Radar não afirma que a API piloto seja serviço oficial de produção com SLA.

## Reproduzir com o motor offline (opcional)

Use o código externamente, sem empacotar Java ou SQLite neste repositório. Exemplo validado com a tag `1.7.3`, commit `354241487cc78173aa4836084b4a29c4da29d353`, Java 25, Maven Wrapper, Flyway e SQLite:

```sh
git clone --depth 1 --branch 1.7.3 https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git motor-rtc
cd motor-rtc
mkdir -p calculadora/db
./mvnw -Dflyway.configFiles=./flyway/flyway-pro.conf -Dmaven.test.skip=true flyway:migrate package
java -Dspring.profiles.active=offline -jar target/api-regime-geral.jar \
  --server.address=127.0.0.1 --server.port=18432 \
  --management.server.address=127.0.0.1 --management.server.port=18433
```

Em outro terminal, no Radar, inicialize a API com `RTC_ENGINE_URL=http://127.0.0.1:18432` e chame `curl -X POST http://127.0.0.1:8000/rtc/regime-geral/demo`. O Radar só aceita HTTP de loopback ao sobrescrever a instância; para outros hosts use HTTPS. Mantenha a configuração sob controle do operador, nunca no formulário. O [código da Receita](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/blob/354241487cc78173aa4836084b4a29c4da29d353/LICENSE) é distribuído em licença MIT.
