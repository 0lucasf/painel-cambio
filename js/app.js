import {
  MOEDAS,
  timestampValido,
  parseCotacoes,
  parseHistorico,
  parseValorEntrada,
  converter,
  formatarMoeda,
  formatarPercentual,
  direcaoVariacao,
  pontosGrafico,
} from './cambio.js';

const URL_COTACOES =
  'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL,BTC-BRL';
const urlHistorico = (codigo) =>
  `https://economia.awesomeapi.com.br/json/daily/${codigo}-BRL/30`;
const CHAVE_CACHE = 'painel-cambio:v1';
const TEMPO_LIMITE_MS = 10000;
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Revalida e normaliza o cache salvo: cache adulterado ou de versão
 * antiga não vira número quebrado na tela. O nome da moeda vem da
 * lista oficial (não do cache), timestamp absurdo é descartado,
 * código repetido entra uma vez só e ask/varBid inválidos viram null.
 * Devolve null se não sobrar nenhuma cotação aproveitável.
 */
export function validarCache(cache) {
  if (!cache || !Array.isArray(cache.cotacoes) || cache.cotacoes.length === 0) {
    return null;
  }
  const vistas = new Set();
  const validas = [];
  for (const c of cache.cotacoes) {
    const moeda = MOEDAS.find((m) => m.codigo === c?.codigo);
    if (!moeda || vistas.has(moeda.codigo)) continue;
    if (
      !Number.isFinite(c.bid) || c.bid <= 0 ||
      !Number.isFinite(c.high) || c.high <= 0 ||
      !Number.isFinite(c.low) || c.low <= 0 ||
      !Number.isFinite(c.pctChange) ||
      timestampValido(c.timestamp) === null
    ) continue;
    vistas.add(moeda.codigo);
    validas.push({
      codigo: moeda.codigo,
      nome: moeda.nome,
      bid: c.bid,
      ask: Number.isFinite(c.ask) && c.ask > 0 ? c.ask : null,
      high: c.high,
      low: c.low,
      varBid: Number.isFinite(c.varBid) ? c.varBid : null,
      pctChange: c.pctChange,
      timestamp: c.timestamp,
    });
  }
  if (validas.length === 0) return null;
  const salvoEm = Number(cache.salvoEm);
  return {
    cotacoes: validas,
    salvoEm: Number.isFinite(salvoEm) && salvoEm > 0 ? salvoEm : null,
  };
}

// Tudo que vem da API entra na tela com textContent/createElement.
// Nada de innerHTML com dado de fora.
export function iniciar(deps = {}) {
  const doc = deps.document ?? document;
  const buscar = deps.fetch ?? ((...args) => fetch(...args));
  const armazenamento = deps.localStorage ?? safeLocalStorage();
  const agora = deps.agora ?? (() => Date.now());

  const el = {
    status: doc.querySelector('#status'),
    erro: doc.querySelector('#erro'),
    erroTexto: doc.querySelector('#erro-texto'),
    tentarDeNovo: doc.querySelector('#tentar-de-novo'),
    atualizar: doc.querySelector('#atualizar'),
    cartoes: doc.querySelector('#cartoes'),
    vazio: doc.querySelector('#vazio'),
    valor: doc.querySelector('#valor'),
    moeda: doc.querySelector('#moeda'),
    direcao: doc.querySelector('#direcao'),
    resultado: doc.querySelector('#conversao-resultado'),
    grafico: doc.querySelector('#grafico'),
    graficoResumo: doc.querySelector('#grafico-resumo'),
    graficoInicio: doc.querySelector('#grafico-inicio'),
    graficoFim: doc.querySelector('#grafico-fim'),
  };

  let cotacoes = [];
  let carregando = false;
  let pedidoGrafico = 0;

  function safeLocalStorage() {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  function lerCache() {
    try {
      const bruto = armazenamento?.getItem(CHAVE_CACHE);
      if (!bruto) return null;
      return validarCache(JSON.parse(bruto));
    } catch {
      return null;
    }
  }

  function salvarCache(lista) {
    try {
      armazenamento?.setItem(
        CHAVE_CACHE,
        JSON.stringify({ cotacoes: lista, salvoEm: agora() }),
      );
    } catch {
      // Armazenamento cheio ou bloqueado: o painel funciona sem cache.
    }
  }

  async function buscarJson(url) {
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
    try {
      const resposta = await buscar(url, { signal: controle.signal });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      return await resposta.json();
    } finally {
      clearTimeout(relogio);
    }
  }

  function formatarDataHora(timestampSegundos) {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampSegundos * 1000));
  }

  function formatarDia(timestampSegundos) {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestampSegundos * 1000));
  }

  function desenharCartoes() {
    el.cartoes.replaceChildren();
    el.vazio.hidden = cotacoes.length > 0;
    for (const c of cotacoes) {
      const cartao = doc.createElement('article');
      cartao.className = 'cartao';

      const titulo = doc.createElement('h3');
      titulo.textContent = `${c.nome} `;
      const codigo = doc.createElement('span');
      codigo.className = 'codigo';
      codigo.textContent = `(${c.codigo})`;
      titulo.appendChild(codigo);

      const preco = doc.createElement('p');
      preco.className = 'preco';
      preco.textContent = formatarMoeda(c.bid, 'BRL');

      const direcao = direcaoVariacao(c.pctChange);
      const variacao = doc.createElement('p');
      variacao.className = `variacao ${direcao}`;
      const seta = direcao === 'alta' ? '▲' : direcao === 'baixa' ? '▼' : '•';
      variacao.textContent = `${seta} ${formatarPercentual(c.pctChange)} hoje`;

      const lista = doc.createElement('dl');
      const linhas = [
        ['Máxima do dia', formatarMoeda(c.high, 'BRL')],
        ['Mínima do dia', formatarMoeda(c.low, 'BRL')],
        ['Cotação de', formatarDataHora(c.timestamp)],
      ];
      for (const [rotulo, valor] of linhas) {
        const dt = doc.createElement('dt');
        dt.textContent = rotulo;
        const dd = doc.createElement('dd');
        dd.textContent = valor;
        lista.appendChild(dt);
        lista.appendChild(dd);
      }

      cartao.appendChild(titulo);
      cartao.appendChild(preco);
      cartao.appendChild(variacao);
      cartao.appendChild(lista);
      el.cartoes.appendChild(cartao);
    }
  }

  function atualizarConversao() {
    const texto = el.valor.value;
    el.resultado.className = 'resultado';
    if (texto.trim() === '') {
      el.resultado.textContent =
        'Digite um valor para converter usando a cotação de compra.';
      return;
    }
    const valor = parseValorEntrada(texto);
    if (valor === null) {
      el.resultado.className = 'resultado invalido';
      el.resultado.textContent =
        'Valor inválido. Use só números, por exemplo 1.000,00.';
      return;
    }
    const cotacao = cotacoes.find((c) => c.codigo === el.moeda.value);
    if (!cotacao) {
      el.resultado.className = 'resultado invalido';
      el.resultado.textContent =
        'Ainda não há cotação dessa moeda para converter. Atualize as cotações.';
      return;
    }
    const convertido = converter(valor, cotacao.bid, el.direcao.value);
    const origem = el.direcao.value === 'paraMoeda' ? 'BRL' : cotacao.codigo;
    const destino = el.direcao.value === 'paraMoeda' ? cotacao.codigo : 'BRL';
    el.resultado.textContent =
      `${formatarMoeda(valor, origem)} = ${formatarMoeda(convertido, destino)}` +
      ` (1 ${cotacao.codigo} = ${formatarMoeda(cotacao.bid, 'BRL')})`;
  }

  function desenharGrafico(serie, codigo) {
    el.grafico.replaceChildren();
    const { pontos, min, max, inicio, fim } = pontosGrafico(serie, 720, 260, 44);
    if (pontos.length === 0) {
      el.graficoResumo.textContent =
        'Sem histórico para desenhar o gráfico desta moeda.';
      el.graficoInicio.textContent = '';
      el.graficoFim.textContent = '';
      return;
    }
    el.graficoResumo.textContent =
      `${codigo}/BRL nos últimos ${pontos.length} dias: ` +
      `mínima de ${formatarMoeda(min, 'BRL')}, máxima de ${formatarMoeda(max, 'BRL')}.`;
    el.graficoInicio.textContent = formatarDia(inicio);
    el.graficoFim.textContent = formatarDia(fim);

    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 720 260');
    svg.setAttribute('role', 'img');
    svg.setAttribute(
      'aria-label',
      `Gráfico de ${codigo} em reais: mínima ${formatarMoeda(min, 'BRL')}, ` +
        `máxima ${formatarMoeda(max, 'BRL')}, de ${formatarDia(inicio)} a ${formatarDia(fim)}.`,
    );

    const rotuloMax = doc.createElementNS(SVG_NS, 'text');
    rotuloMax.setAttribute('x', '44');
    rotuloMax.setAttribute('y', '30');
    rotuloMax.setAttribute('class', 'rotulo');
    rotuloMax.textContent = formatarMoeda(max, 'BRL');
    svg.appendChild(rotuloMax);

    const rotuloMin = doc.createElementNS(SVG_NS, 'text');
    rotuloMin.setAttribute('x', '44');
    rotuloMin.setAttribute('y', '246');
    rotuloMin.setAttribute('class', 'rotulo');
    rotuloMin.textContent = formatarMoeda(min, 'BRL');
    svg.appendChild(rotuloMin);

    if (pontos.length === 1) {
      const circulo = doc.createElementNS(SVG_NS, 'circle');
      circulo.setAttribute('cx', String(pontos[0].x));
      circulo.setAttribute('cy', String(pontos[0].y));
      circulo.setAttribute('r', '5');
      circulo.setAttribute('class', 'ponto');
      svg.appendChild(circulo);
    } else {
      const linha = doc.createElementNS(SVG_NS, 'polyline');
      linha.setAttribute(
        'points',
        pontos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      );
      linha.setAttribute('class', 'linha');
      svg.appendChild(linha);
    }
    el.grafico.appendChild(svg);
  }

  async function carregarGrafico() {
    const codigo = el.moeda.value;
    const pedido = ++pedidoGrafico;
    try {
      const json = await buscarJson(urlHistorico(codigo));
      // Troca rápida de moeda: só a resposta do último pedido desenha.
      if (pedido !== pedidoGrafico) return;
      desenharGrafico(parseHistorico(json), codigo);
    } catch {
      if (pedido !== pedidoGrafico) return;
      el.grafico.replaceChildren();
      el.graficoResumo.textContent =
        'Não consegui carregar o histórico de 30 dias agora.';
      el.graficoInicio.textContent = '';
      el.graficoFim.textContent = '';
    }
  }

  async function carregar() {
    if (carregando) return;
    carregando = true;
    el.atualizar.disabled = true;
    el.status.textContent = 'Carregando cotações…';
    el.erro.hidden = true;
    try {
      const json = await buscarJson(URL_COTACOES);
      const { cotacoes: novas, descartadas } = parseCotacoes(json);
      cotacoes = novas;
      salvarCache(cotacoes);
      desenharCartoes();
      atualizarConversao();
      const maisRecente = Math.max(...cotacoes.map((c) => c.timestamp));
      el.status.textContent =
        `Cotações atualizadas. Cotação mais recente de ${formatarDataHora(maisRecente)}.` +
        (descartadas.length
          ? ` Sem dado válido para: ${descartadas.join(', ')}.`
          : '');
      await carregarGrafico();
    } catch {
      const cache = lerCache();
      if (cache) {
        cotacoes = cache.cotacoes;
        desenharCartoes();
        atualizarConversao();
        const quando = cache.salvoEm
          ? formatarDataHora(cache.salvoEm / 1000)
          : 'uma visita anterior';
        el.erroTexto.textContent =
          `Não consegui falar com a API agora. Mostrando as últimas cotações ` +
          `salvas neste navegador, de ${quando} — podem estar desatualizadas.`;
        el.status.textContent = 'Cotações antigas, salvas neste navegador.';
      } else {
        cotacoes = [];
        desenharCartoes();
        atualizarConversao();
        el.erroTexto.textContent =
          'Não consegui carregar as cotações. Confira a conexão e tente de novo.';
        el.status.textContent = 'Erro ao carregar as cotações.';
      }
      el.erro.hidden = false;
    } finally {
      carregando = false;
      el.atualizar.disabled = false;
    }
  }

  el.atualizar.addEventListener('click', carregar);
  el.tentarDeNovo.addEventListener('click', carregar);
  el.valor.addEventListener('input', atualizarConversao);
  el.direcao.addEventListener('change', atualizarConversao);
  el.moeda.addEventListener('change', () => {
    atualizarConversao();
    carregarGrafico();
  });

  desenharCartoes();
  const pronto = carregar();
  return { pronto, carregar };
}

if (
  typeof document !== 'undefined' &&
  !globalThis.__PAINEL_CAMBIO_SEM_AUTO_INICIO__
) {
  iniciar();
}
