# Painel de câmbio

Página simples para acompanhar quanto valem dólar, euro, libra e bitcoin em
reais, converter valores e ver como cada moeda se comportou nos últimos
30 dias. Sem cadastro, sem chave de API e sem instalar nada além de um
servidor de arquivos estáticos.

## Funcionalidades

- Cartões com a cotação de compra (bid) de USD, EUR, GBP e BTC, variação
  percentual do dia com seta e cor, máxima e mínima do dia e o horário da
  cotação.
- Conversor nos dois sentidos (reais → moeda e moeda → reais), aceitando o
  valor digitado do jeito brasileiro (`1.000,00`) e avisando quando a
  entrada é inválida.
- Gráfico dos últimos 30 dias da moeda escolhida, desenhado em SVG na mão,
  com mínima, máxima e as datas inicial e final.
- Botão de atualizar manual (sem polling: a página só busca de novo quando
  você pede ou troca a moeda do gráfico).
- Estados de carregando, erro com botão "tentar de novo" e vazio. Se a API
  cair depois de uma carga boa, o painel mostra as últimas cotações salvas
  neste navegador, com aviso claro de que são antigas e de quando são.

## Tecnologias

HTML, CSS e JavaScript puro (módulos ES), sem framework, sem build e sem
CDN. As cotações vêm da [AwesomeAPI](https://docs.awesomeapi.com.br/api-de-moedas),
pública e sem chave:

- `GET https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL,BTC-BRL`
- `GET https://economia.awesomeapi.com.br/json/daily/USD-BRL/30` (histórico)

## Como rodar

Na pasta do projeto:

```bash
python3 -m http.server 8000
```

Depois abra <http://localhost:8000> no navegador. Precisa de internet para
buscar as cotações na AwesomeAPI.

## Como rodar os testes

Com Node 20 ou mais novo (desenvolvido e testado no Node v24.22.1):

```bash
npm test
```

A suíte (`testes/cambio.test.js`, com `node:test`) cobre a lógica pura de
`js/cambio.js`: parse da resposta da API com fixtures no formato real,
descarte de moeda com dado inválido, conversão nos dois sentidos, entrada
digitada, formatação pt-BR e os pontos do gráfico (série normal, vazia,
um ponto só e valores iguais). Não há dependências para instalar.

## Decisões

- **AwesomeAPI sem chave**: é gratuita, não pede cadastro e responde com
  CORS liberado, então o navegador chama direto, sem backend nem segredo
  no código.
- **Validação na entrada**: a API manda os números como strings; tudo é
  convertido e conferido (vazio, texto, `NaN`, zero ou negativo descarta a
  moeda) antes de virar número na tela. A requisição tem tempo limite de
  10 segundos com `AbortController`.
- **Texto como texto**: a renderização usa só `textContent` e
  `createElement`/`createElementNS`, nunca `innerHTML` com dado da API.
- **Cache local**: a última carga boa fica no `localStorage`
  (`painel-cambio:v1`) e é revalidada ao ser lida; ela só aparece se a API
  falhar, sempre com o aviso de dado antigo.
- **Gráfico na mão**: SVG gerado a partir dos pontos calculados em
  `pontosGrafico`, sem biblioteca de gráficos.
- **Conversão pelo bid**: o conversor usa a mesma cotação de compra do
  cartão, para o número bater com o que está na tela.

## Limitações

- Depende da AwesomeAPI estar no ar e pode haver atraso em relação à
  cotação de mercado; em feriado ou fim de semana o horário da cotação
  pode ser de horas atrás (o cartão mostra esse horário).
- É um painel de consulta, não é recomendação de compra ou venda, e a
  conversão não considera taxas, spread de casa de câmbio nem impostos.
- O cache é só deste navegador e guarda apenas as cotações, não o
  histórico.
- Neste ambiente de desenvolvimento não havia navegador real disponível:
  a lógica e a página foram exercitadas por testes automatizados e um
  DOM simulado, mas o visual final não foi conferido num navegador de
  verdade.
