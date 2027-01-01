// Lógica pura do painel: parse da AwesomeAPI, conversão, formatação e
// preparo dos pontos do gráfico. Nada aqui mexe no DOM nem faz fetch,
// então dá para testar tudo com node:test.

export const MOEDAS = [
  { codigo: 'USD', nome: 'Dólar americano' },
  { codigo: 'EUR', nome: 'Euro' },
  { codigo: 'GBP', nome: 'Libra esterlina' },
  { codigo: 'BTC', nome: 'Bitcoin' },
];

const CODIGOS = MOEDAS.map((m) => m.codigo);

// A API manda os números como string ("5.6487"). Aceita string ou número,
// recusa vazio, texto, NaN e infinito devolvendo null.
export function numeroDaApi(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor !== 'string' || valor.trim() === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function positivo(valor) {
  const n = numeroDaApi(valor);
  return n !== null && n > 0 ? n : null;
}

// Timestamp em segundos dentro de uma faixa plausível (2000 a 2100).
// Valor absurdo vindo da API/cache viraria "Invalid Date" e quebraria
// a formatação da tela; aqui ele é descartado como dado inválido.
export function timestampValido(valor) {
  const n = positivo(valor);
  return n !== null && n >= 946684800 && n <= 4102444800 ? n : null;
}

// Resposta de /json/last/USD-BRL,EUR-BRL,GBP-BRL,BTC-BRL:
// { USDBRL: { code, high, low, varBid, pctChange, bid, ask, timestamp,
// create_date }, EURBRL: {...}, ... } com os valores como strings.
// Moeda com dado inválido é descartada e entra em `descartadas`; se nenhuma
// sobrar, lança erro para a tela mostrar o estado de erro.
export function parseCotacoes(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('Resposta da API em formato inesperado.');
  }
  const cotacoes = [];
  const descartadas = [];
  for (const moeda of MOEDAS) {
    const bruto = json[`${moeda.codigo}BRL`];
    if (!bruto || typeof bruto !== 'object') {
      descartadas.push(moeda.codigo);
      continue;
    }
    const bid = positivo(bruto.bid);
    const high = positivo(bruto.high);
    const low = positivo(bruto.low);
    const pctChange = numeroDaApi(bruto.pctChange);
    const timestamp = timestampValido(bruto.timestamp);
    if (bid === null || high === null || low === null || pctChange === null || timestamp === null) {
      descartadas.push(moeda.codigo);
      continue;
    }
    cotacoes.push({
      codigo: moeda.codigo,
      nome: moeda.nome,
      bid,
      ask: positivo(bruto.ask),
      high,
      low,
      varBid: numeroDaApi(bruto.varBid),
      pctChange,
      timestamp,
    });
  }
  if (cotacoes.length === 0) {
    throw new Error('Nenhuma cotação válida na resposta da API.');
  }
  return { cotacoes, descartadas };
}

// Resposta de /json/daily/USD-BRL/30: array do mais recente para o mais
// antigo; só o primeiro item traz code/name/create_date. Devolve a série
// em ordem cronológica, só com bid e timestamp válidos.
export function parseHistorico(json) {
  if (!Array.isArray(json)) {
    throw new Error('Histórico da API em formato inesperado.');
  }
  const serie = [];
  for (const item of json) {
    if (!item || typeof item !== 'object') continue;
    const bid = positivo(item.bid);
    const timestamp = timestampValido(item.timestamp);
    if (bid === null || timestamp === null) continue;
    serie.push({ bid, timestamp });
  }
  serie.sort((a, b) => a.timestamp - b.timestamp);
  return serie;
}

// Valor digitado pela pessoa: aceita "1.234,56", "1234,56", "1234.56" e
// " 10 ". Vazio, texto, negativo, mais de um separador decimal ou
// agrupamento de milhar inválido ("1.2.3,45") -> null.
export function parseValorEntrada(texto) {
  if (typeof texto !== 'string') return null;
  let limpo = texto.trim().replace(/\s/g, '');
  if (limpo === '') return null;
  if (limpo.includes(',')) {
    // Vírgula é o decimal; ponto, se houver, é separador de milhar e só
    // vale em grupos de três dígitos: "1.234.567,89" sim, "1.2.3,45" não.
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d+$/.test(limpo)) return null;
    limpo = limpo.replace(/\./g, '').replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$/.test(limpo)) return null;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// direcao: 'paraMoeda' (R$ -> moeda) ou 'paraReal' (moeda -> R$).
// Usa o bid (preço de compra) como taxa, igual ao cartão da moeda.
export function converter(valor, cotacaoBid, direcao) {
  if (!Number.isFinite(valor) || valor < 0) {
    throw new RangeError('Valor inválido para conversão.');
  }
  if (!Number.isFinite(cotacaoBid) || cotacaoBid <= 0) {
    throw new RangeError('Cotação inválida para conversão.');
  }
  if (direcao === 'paraMoeda') return valor / cotacaoBid;
  if (direcao === 'paraReal') return valor * cotacaoBid;
  throw new RangeError('Direção de conversão desconhecida.');
}

const formatadores = new Map();
function formatadorMoeda(codigo) {
  if (!formatadores.has(codigo)) {
    formatadores.set(
      codigo,
      new Intl.NumberFormat('pt-BR', { style: 'currency', currency: codigo }),
    );
  }
  return formatadores.get(codigo);
}

// BTC com 2 casas viraria "BTC 0,00" para valores pequenos, então ele usa
// até 8 casas decimais sem zeros à direita.
export function formatarMoeda(valor, codigo) {
  if (!Number.isFinite(valor)) return '—';
  if (codigo === 'BTC') {
    const numero = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    }).format(valor);
    return `BTC ${numero}`;
  }
  return formatadorMoeda(codigo).format(valor);
}

export function formatarPercentual(pct) {
  if (!Number.isFinite(pct)) return '—';
  const sinal = pct > 0 ? '+' : pct < 0 ? '−' : '';
  const numero = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(pct));
  return `${sinal}${numero}%`;
}

export function direcaoVariacao(pct) {
  if (!Number.isFinite(pct) || pct === 0) return 'neutra';
  return pct > 0 ? 'alta' : 'baixa';
}

// Transforma a série em coordenadas do SVG. Série vazia -> sem pontos e
// min/max null; um ponto só -> centro; valores todos iguais -> linha no
// meio (sem dividir por zero).
export function pontosGrafico(serie, largura, altura, margem) {
  const validos = (Array.isArray(serie) ? serie : []).filter(
    (p) => p && Number.isFinite(p.bid) && p.bid > 0 && Number.isFinite(p.timestamp),
  );
  if (validos.length === 0) {
    return { pontos: [], min: null, max: null, inicio: null, fim: null };
  }
  const bids = validos.map((p) => p.bid);
  const min = Math.min(...bids);
  const max = Math.max(...bids);
  const larguraUtil = largura - margem * 2;
  const alturaUtil = altura - margem * 2;
  const pontos = validos.map((p, i) => {
    const x =
      validos.length === 1
        ? largura / 2
        : margem + (i / (validos.length - 1)) * larguraUtil;
    const y =
      max === min
        ? altura / 2
        : margem + (1 - (p.bid - min) / (max - min)) * alturaUtil;
    return { x, y, bid: p.bid, timestamp: p.timestamp };
  });
  return {
    pontos,
    min,
    max,
    inicio: validos[0].timestamp,
    fim: validos[validos.length - 1].timestamp,
  };
}
