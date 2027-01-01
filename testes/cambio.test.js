import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  numeroDaApi,
  parseCotacoes,
  parseHistorico,
  parseValorEntrada,
  converter,
  formatarMoeda,
  formatarPercentual,
  direcaoVariacao,
  pontosGrafico,
} from '../js/cambio.js';

// Fixture no formato real da AwesomeAPI, copiada de um curl de verdade
// (25/12/2026): valores como strings, uma chave por par.
const RESPOSTA_LAST = {
  USDBRL: {
    code: 'USD', codein: 'BRL', name: 'Dólar Americano/Real Brasileiro',
    high: '5.656', low: '5.6453', varBid: '0.0034', pctChange: '0.060229',
    bid: '5.6487', ask: '5.6497', timestamp: '1798115430',
    create_date: '2026-12-24 09:30:30',
  },
  EURBRL: {
    code: 'EUR', codein: 'BRL', name: 'Euro/Real Brasileiro',
    high: '6.0543', low: '6.0428', varBid: '-0.0029', pctChange: '-0.047961',
    bid: '6.0433', ask: '6.0453', timestamp: '1798192690',
    create_date: '2026-12-25 06:58:10',
  },
  GBPBRL: {
    code: 'GBP', codein: 'BRL', name: 'Libra Esterlina/Real Brasileiro',
    high: '7.24236', low: '7.18907', varBid: '0.027674', pctChange: '0.384479',
    bid: '7.22543', ask: '7.24638', timestamp: '1798135731',
    create_date: '2026-12-24 15:08:51',
  },
  BTCBRL: {
    code: 'BTC', codein: 'BRL', name: 'Bitcoin/Real Brasileiro',
    high: '289395', low: '275226', varBid: '5457', pctChange: '1.97',
    bid: '282517', ask: '282518', timestamp: '1798224053',
    create_date: '2026-12-25 15:40:53',
  },
};

// Histórico real: array do mais recente ao mais antigo, e só o primeiro
// item traz code/name/create_date.
const RESPOSTA_DAILY = [
  {
    code: 'USD', codein: 'BRL', name: 'Dólar Americano/Real Brasileiro',
    high: '5.656', low: '5.6453', varBid: '0.0034', pctChange: '0.060229',
    bid: '5.6487', ask: '5.6497', timestamp: '1798115428',
    create_date: '2026-12-24 09:30:28',
  },
  {
    high: '5.6695', low: '5.638', varBid: '-0.0143', pctChange: '-0.252664',
    bid: '5.6453', ask: '5.6458', timestamp: '1798063577',
  },
  {
    high: '5.6777', low: '5.6404', varBid: '0.0177', pctChange: '0.313723',
    bid: '5.6596', ask: '5.6597', timestamp: '1797981240',
  },
];

test('parseCotacoes lê a resposta real e converte as strings em números', () => {
  const { cotacoes, descartadas } = parseCotacoes(RESPOSTA_LAST);
  assert.equal(cotacoes.length, 4);
  assert.deepEqual(descartadas, []);
  const usd = cotacoes.find((c) => c.codigo === 'USD');
  assert.equal(usd.bid, 5.6487);
  assert.equal(usd.high, 5.656);
  assert.equal(usd.low, 5.6453);
  assert.equal(usd.pctChange, 0.060229);
  assert.equal(usd.timestamp, 1798115430);
  const btc = cotacoes.find((c) => c.codigo === 'BTC');
  assert.equal(btc.bid, 282517);
});

test('parseCotacoes descarta moeda faltando ou com lixo, mantém as boas', () => {
  const resposta = structuredClone(RESPOSTA_LAST);
  delete resposta.GBPBRL;
  resposta.EURBRL.bid = 'não é número';
  const { cotacoes, descartadas } = parseCotacoes(resposta);
  assert.deepEqual(cotacoes.map((c) => c.codigo), ['USD', 'BTC']);
  assert.deepEqual(descartadas, ['EUR', 'GBP']);
});

test('parseCotacoes recusa bid zero, negativo, vazio e pctChange inválido', () => {
  for (const estrago of [
    (r) => { r.USDBRL.bid = '0'; },
    (r) => { r.USDBRL.bid = '-5.64'; },
    (r) => { r.USDBRL.bid = ''; },
    (r) => { r.USDBRL.pctChange = 'NaN'; },
    (r) => { r.USDBRL.timestamp = 'ontem'; },
  ]) {
    const resposta = structuredClone(RESPOSTA_LAST);
    estrago(resposta);
    const { cotacoes, descartadas } = parseCotacoes(resposta);
    assert.ok(descartadas.includes('USD'));
    assert.equal(cotacoes.length, 3);
  }
});

test('parseCotacoes lança erro se nada presta ou o formato é outro', () => {
  assert.throws(() => parseCotacoes(null));
  assert.throws(() => parseCotacoes([]));
  assert.throws(() => parseCotacoes({}));
  assert.throws(() => parseCotacoes({ USDBRL: { bid: 'lixo' } }));
});

test('numeroDaApi aceita string e número, recusa lixo', () => {
  assert.equal(numeroDaApi('5.6487'), 5.6487);
  assert.equal(numeroDaApi('-0.047961'), -0.047961);
  assert.equal(numeroDaApi(42), 42);
  assert.equal(numeroDaApi(''), null);
  assert.equal(numeroDaApi('   '), null);
  assert.equal(numeroDaApi('abc'), null);
  assert.equal(numeroDaApi(NaN), null);
  assert.equal(numeroDaApi(Infinity), null);
  assert.equal(numeroDaApi(null), null);
  assert.equal(numeroDaApi(undefined), null);
});

test('parseHistorico ordena do antigo ao recente e ignora item inválido', () => {
  const serie = parseHistorico([
    ...RESPOSTA_DAILY,
    { bid: 'lixo', timestamp: '1797900000' },
    { bid: '5.60' },
    null,
  ]);
  assert.equal(serie.length, 3);
  assert.deepEqual(
    serie.map((p) => p.timestamp),
    [1797981240, 1798063577, 1798115428],
  );
  assert.equal(serie[2].bid, 5.6487);
});

test('parseHistorico com array vazio devolve série vazia; formato errado lança', () => {
  assert.deepEqual(parseHistorico([]), []);
  assert.throws(() => parseHistorico({}));
  assert.throws(() => parseHistorico(null));
});

test('parseValorEntrada entende o jeito brasileiro de digitar', () => {
  assert.equal(parseValorEntrada('1.234,56'), 1234.56);
  assert.equal(parseValorEntrada('1234,56'), 1234.56);
  assert.equal(parseValorEntrada('1234.56'), 1234.56);
  assert.equal(parseValorEntrada(' 10 '), 10);
  assert.equal(parseValorEntrada('0'), 0);
  assert.equal(parseValorEntrada('0,001'), 0.001);
});

test('parseValorEntrada recusa agrupamento de milhar inválido', () => {
  // Ponto antes da vírgula só vale como milhar em grupos de três dígitos.
  for (const texto of ['1.2.3,45', '12.34,56', '1.2345,67', '1,234.56', '.234,56', '1234.,56']) {
    assert.equal(parseValorEntrada(texto), null, texto);
  }
  assert.equal(parseValorEntrada('1.234.567,89'), 1234567.89);
  assert.equal(parseValorEntrada('12.345,67'), 12345.67);
});

test('parseValorEntrada recusa vazio, texto, negativo e separador repetido', () => {
  for (const texto of ['', '   ', 'abc', '-10', '1,2,3', '1.2.3', 'R$ 10', '1e3']) {
    assert.equal(parseValorEntrada(texto), null, texto);
  }
  assert.equal(parseValorEntrada(null), null);
  assert.equal(parseValorEntrada(10), null);
});

test('converter vai nos dois sentidos usando o bid', () => {
  assert.ok(Math.abs(converter(564.87, 5.6487, 'paraMoeda') - 100) < 1e-9);
  assert.ok(Math.abs(converter(100, 5.6487, 'paraReal') - 564.87) < 1e-9);
  assert.equal(converter(0, 5.6487, 'paraMoeda'), 0);
  // Ida e volta devolve o valor original.
  const ida = converter(1000, 6.0433, 'paraMoeda');
  assert.ok(Math.abs(converter(ida, 6.0433, 'paraReal') - 1000) < 1e-9);
});

test('converter recusa valor negativo, cotação inválida e direção errada', () => {
  assert.throws(() => converter(-1, 5.64, 'paraMoeda'), RangeError);
  assert.throws(() => converter(NaN, 5.64, 'paraMoeda'), RangeError);
  assert.throws(() => converter(10, 0, 'paraReal'), RangeError);
  assert.throws(() => converter(10, -5.64, 'paraReal'), RangeError);
  assert.throws(() => converter(10, 5.64, 'lado'), RangeError);
});

test('formatarMoeda usa pt-BR e BTC não some com 2 casas', () => {
  assert.equal(formatarMoeda(5.6487, 'BRL'), 'R$ 5,65');
  assert.equal(formatarMoeda(1234.5, 'USD'), 'US$ 1.234,50');
  assert.equal(formatarMoeda(282517, 'BRL'), 'R$ 282.517,00');
  assert.equal(formatarMoeda(0.00123, 'BTC'), 'BTC 0,00123');
  assert.equal(formatarMoeda(1, 'BTC'), 'BTC 1,00');
  assert.equal(formatarMoeda(NaN, 'BRL'), '—');
});

test('formatarPercentual mostra sinal e vírgula decimal', () => {
  assert.equal(formatarPercentual(0.384479), '+0,38%');
  assert.equal(formatarPercentual(-0.047961), '−0,05%');
  assert.equal(formatarPercentual(0), '0,00%');
  assert.equal(formatarPercentual(1.97), '+1,97%');
  assert.equal(formatarPercentual(NaN), '—');
});

test('direcaoVariacao separa alta, baixa e neutra', () => {
  assert.equal(direcaoVariacao(0.06), 'alta');
  assert.equal(direcaoVariacao(-0.05), 'baixa');
  assert.equal(direcaoVariacao(0), 'neutra');
  assert.equal(direcaoVariacao(NaN), 'neutra');
});

test('pontosGrafico mapeia a série normal dentro da caixa', () => {
  const serie = parseHistorico(RESPOSTA_DAILY);
  const { pontos, min, max, inicio, fim } = pontosGrafico(serie, 720, 260, 44);
  assert.equal(pontos.length, 3);
  assert.equal(min, 5.6453);
  assert.equal(max, 5.6596);
  assert.equal(inicio, 1797981240);
  assert.equal(fim, 1798115428);
  // Primeiro ponto na margem esquerda, último na direita.
  assert.equal(pontos[0].x, 44);
  assert.equal(pontos[2].x, 720 - 44);
  // O maior bid fica no topo (y menor), o menor embaixo.
  assert.equal(pontos[0].y, 44);
  assert.equal(pontos[1].y, 260 - 44);
  for (const p of pontos) {
    assert.ok(p.x >= 44 && p.x <= 720 - 44);
    assert.ok(p.y >= 44 && p.y <= 260 - 44);
  }
});

test('pontosGrafico com série vazia não quebra', () => {
  const resultado = pontosGrafico([], 720, 260, 44);
  assert.deepEqual(resultado.pontos, []);
  assert.equal(resultado.min, null);
  assert.equal(resultado.max, null);
  assert.deepEqual(pontosGrafico(null, 720, 260, 44).pontos, []);
  assert.deepEqual(pontosGrafico([{ bid: 'x', timestamp: 1 }], 720, 260, 44).pontos, []);
});

test('pontosGrafico com um ponto só põe o ponto no centro', () => {
  const { pontos, min, max } = pontosGrafico(
    [{ bid: 5.64, timestamp: 1798115428 }],
    720,
    260,
    44,
  );
  assert.equal(pontos.length, 1);
  assert.equal(pontos[0].x, 360);
  assert.equal(pontos[0].y, 130);
  assert.equal(min, 5.64);
  assert.equal(max, 5.64);
});

test('pontosGrafico com valores iguais desenha linha no meio, sem NaN', () => {
  const serie = [1, 2, 3].map((i) => ({ bid: 5.64, timestamp: i * 86400 }));
  const { pontos } = pontosGrafico(serie, 720, 260, 44);
  assert.equal(pontos.length, 3);
  for (const p of pontos) {
    assert.equal(p.y, 130);
    assert.ok(Number.isFinite(p.x));
  }
});

// --- Homologação 31/12/2026: timestamp absurdo e cache adulterado ---

test('cotação com timestamp absurdo é descartada, não quebra a tela', () => {
  const resposta = structuredClone(RESPOSTA_LAST);
  resposta.USDBRL.timestamp = '999999999999999';
  const { cotacoes, descartadas } = parseCotacoes(resposta);
  assert.ok(descartadas.includes('USD'));
  assert.ok(!cotacoes.some((c) => c.codigo === 'USD'));
});

test('histórico descarta ponto com timestamp absurdo', () => {
  const serie = parseHistorico([
    { bid: '5.64', timestamp: '1798115428' },
    { bid: '5.65', timestamp: '999999999999999' },
  ]);
  assert.equal(serie.length, 1);
});

test('cache adulterado é normalizado: nome oficial, sem duplicar, sem timestamp absurdo', async () => {
  globalThis.__PAINEL_CAMBIO_SEM_AUTO_INICIO__ = true;
  const { validarCache } = await import('../js/app.js');
  const cache = validarCache({
    salvoEm: 1798115430000,
    cotacoes: [
      // sem nome, ask/varBid lixo: nome vem da lista oficial
      { codigo: 'USD', bid: 5.64, high: 5.65, low: 5.63, pctChange: 0.1, timestamp: 1798115430, ask: 'lixo', varBid: null },
      // duplicado: entra uma vez só
      { codigo: 'USD', bid: 9.99, high: 9.99, low: 9.99, pctChange: 0, timestamp: 1798115430 },
      // timestamp absurdo: descartado
      { codigo: 'EUR', bid: 6.04, high: 6.05, low: 6.03, pctChange: 0, timestamp: 999999999999999 },
      // código desconhecido: descartado
      { codigo: 'XXX', bid: 1, high: 1, low: 1, pctChange: 0, timestamp: 1798115430 },
    ],
  });
  assert.equal(cache.cotacoes.length, 1);
  assert.equal(cache.cotacoes[0].nome, 'Dólar americano');
  assert.equal(cache.cotacoes[0].bid, 5.64);
  assert.equal(cache.cotacoes[0].ask, null);
  assert.equal(validarCache({ cotacoes: [{ codigo: 'USD', bid: -1 }] }), null);
  assert.equal(validarCache(null), null);
});
