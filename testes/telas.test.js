// O que dá para conferir das telas sem abrir um navegador.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { agruparPorCategoria } from '../public/js/agrupar.js';
import { diaDe, diaEHora, emReais, hora, nomeDaMesa, plural, tempoDesde } from '../public/js/formatar.js';
import { lancarItem } from '../public/js/salvar-item.js';
import { abrirLoja, COCA, LANCHE, limparMesas } from './apoio.js';

const PUBLICA = path.join(import.meta.dirname, '../public');
const ler = (arquivo) => readFileSync(path.join(PUBLICA, arquivo), 'utf8');
const scripts = readdirSync(path.join(PUBLICA, 'js')).map((nome) => `js/${nome}`);
const paginas = readdirSync(PUBLICA).filter((nome) => nome.endsWith('.html'));

let loja;
let ana;
let caixa;

before(async () => {
  loja = await abrirLoja();
  ({ ana, caixa } = loja);
});
after(() => loja.fechar());
beforeEach(limparMesas);

// ---------- Segurança ----------

test('nenhuma tela escreve HTML: só textContent', () => {
  assert.ok(scripts.length > 0);
  for (const arquivo of scripts) {
    assert.doesNotMatch(ler(arquivo), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|setHTML/, arquivo);
  }
});

// O cabeçalho CSP faz o navegador ignorar os três, sem dar erro na tela. Melhor o teste avisar.
test('nenhuma página tem script, estilo ou evento escrito dentro do HTML', () => {
  assert.ok(paginas.length > 0);
  for (const arquivo of paginas) {
    const html = ler(arquivo).replace(/<!--[\s\S]*?-->/g, '');
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son[a-z]+=/i, arquivo);
  }
});

test('o navegador recebe as páginas e tudo o que elas usam, e nada do servidor', async () => {
  const abrir = (caminho) => fetch(`${loja.servidor.endereco}${caminho}`);

  const usados = new Set(scripts.map((arquivo) => `/${arquivo}`));
  for (const arquivo of paginas) {
    usados.add(`/${arquivo}`);
    for (const [, caminho] of ler(arquivo).matchAll(/(?:src|href)="(\/[^"]*)"/g)) usados.add(caminho);
  }
  for (const arquivo of scripts) {
    // O navegador resolve "../../compartilhado/regras.js" a partir do endereço do script.
    for (const [, caminho] of ler(arquivo).matchAll(/(?:from|import) '([^']+)'/g)) {
      usados.add(new URL(caminho, `http://x/${arquivo}`).pathname);
    }
  }

  assert.ok(usados.has('/compartilhado/regras.js'));
  for (const caminho of usados) assert.equal((await abrir(caminho)).status, 200, caminho);
  for (const caminho of ['/src/app.js', '/.env', '/package.json']) {
    assert.equal((await abrir(caminho)).status, 404, caminho);
  }
});

// ---------- Como aparece escrito ----------

test('horário e dia saem em Brasília, com o computador em UTC', () => {
  assert.equal(new Date().getTimezoneOffset(), 0, 'os testes deveriam rodar em UTC');
  assert.equal(hora('2026-12-02T22:12:00.000Z'), '19:12');
  assert.equal(diaEHora('2026-12-03T00:30:00.000Z'), '02/12/2026 às 21:30');
  assert.equal(diaDe('2026-12-03T02:59:59.000Z'), '2026-12-02');
  assert.equal(diaDe('2026-12-03T03:00:00.000Z'), '2026-12-03');
});

test('dinheiro, tempo e nomes', () => {
  // O espaço depois do R$ é um que não quebra de linha ( ).
  assert.equal(emReais(3200), 'R$ 32,00');
  assert.equal(emReais(123456), 'R$ 1.234,56');
  assert.equal(emReais(0), 'R$ 0,00');

  const haMinutos = (minutos) => tempoDesde(new Date(Date.now() - minutos * 60_000 - 1000));
  assert.deepEqual([0, 1, 59, 60, 125].map(haMinutos), ['agora', '1 min', '59 min', '1h00', '2h05']);
  assert.equal(haMinutos(-10), 'agora', 'relógio do aparelho atrasado');

  assert.deepEqual([0, 1, 2].map((n) => plural(n, 'item', 'itens')), ['0 itens', '1 item', '2 itens']);
  assert.equal(nomeDaMesa({ numero: 2, nome: null }), 'Mesa 2');
  assert.equal(nomeDaMesa({ numero: 2, nome: 'Varanda' }), 'Mesa 2 · Varanda');
});

// ---------- Cardápio em grupos ----------

test('cardápio em grupos: na ordem das categorias, por preço, com os indisponíveis no fim', () => {
  const categorias = [
    { valor: 'space', label: 'Space' },
    { valor: 'smash', label: 'Smash' },
    { valor: 'combo', label: 'Combos' },
    { valor: 'bebidas', label: 'Bebidas' },
  ];
  const item = (nome, precoCentavos, categoriasDoItem, indisponivel = false) => ({
    nome,
    precoCentavos,
    categorias: categoriasDoItem,
    indisponivel,
  });
  // Do mais barato ao mais caro e tudo misturado, como chega do servidor.
  const itens = [
    item('Água', 400, ['bebidas']),
    item('Suco', 600, ['bebidas'], true),
    item('Coca', 700, ['bebidas']),
    item('Space Salada', 1990, ['space'], true),
    item('Space Dog', 2200, ['space'], true),
    item('Space Bacon', 3200, ['space']),
    item('Space Duplo', 3900, ['space']),
    item('Combo com Coca', 5200, ['combo', 'bebidas']),
  ];

  const grupos = agruparPorCategoria({ categorias, itens });
  assert.deepEqual(
    grupos.map(({ label, itens: doGrupo }) => [label, doGrupo.map(({ nome }) => nome)]),
    [
      ['Space', ['Space Bacon', 'Space Duplo', 'Space Salada', 'Space Dog']],
      // Smash não tem item, então não vira um título sozinho.
      ['Combos', ['Combo com Coca']],
      ['Bebidas', ['Água', 'Coca', 'Combo com Coca', 'Suco']],
    ],
  );
  assert.equal(itens[0].nome, 'Água', 'o cardápio que chegou não pode ser embaralhado');
});

// ---------- A internet cai no meio de um lançamento ----------

// Roda o salvar-item.js das telas contra o servidor de verdade, como se fosse o celular da Ana.
// "quedas" diz o que acontece com cada pedido, em ordem: 'resposta' = o servidor gravou, mas a
// resposta não chegou; 'pedido' = nem saiu do celular; qualquer outra coisa = correu tudo bem.
async function noCelular(quedas, acao) {
  const fetchDeVerdade = globalThis.fetch;
  const pedidos = [];
  globalThis.fetch = async (caminho, { signal, ...opcoes }) => {
    const queda = quedas.shift();
    pedidos.push(opcoes.method);
    if (queda === 'pedido') throw new TypeError('Failed to fetch');
    const headers = { ...opcoes.headers, Cookie: ana.cookie };
    const resposta = await fetchDeVerdade(`${loja.servidor.endereco}${caminho}`, { ...opcoes, headers });
    if (queda === 'resposta') throw new TypeError('Failed to fetch');
    return resposta;
  };
  try {
    return { ...(await acao()), pedidos };
  } finally {
    globalThis.fetch = fetchDeVerdade;
  }
}

const { itemId, ...UM_LANCHE } = LANCHE;
const DOIS_LANCHES = { ...UM_LANCHE, quantidade: 2 };

// O primeiro toque, com 1 lanche, que termina em "sem conexão".
async function primeiroToqueFalha(comanda, queda) {
  await assert.rejects(
    noCelular([queda], () => lancarItem(comanda.id, 'l1', { itemId, escolhas: UM_LANCHE, repetindo: false })),
    (erro) => erro.semResposta && erro.codigo === 'SEM_CONEXAO',
  );
}

const tocarDeNovo = (comanda, escolhas, quedas = []) =>
  noCelular(quedas, () => lancarItem(comanda.id, 'l1', { itemId, escolhas, repetindo: true }));

const naComanda = async (comanda) =>
  (await caixa.pedir('GET', `/comandas/${comanda.id}`)).dados.itens.map(({ nome, quantidade }) => [nome, quantidade]);

test('internet boa: um lançamento é um pedido só', async () => {
  const comanda = await loja.abrirMesa(2);
  const { comanda: nova, problema, pedidos } = await noCelular([], () =>
    lancarItem(comanda.id, 'l1', { itemId, escolhas: UM_LANCHE, repetindo: false }),
  );
  assert.equal(problema, null);
  assert.equal(nova.itens.length, 1);
  assert.deepEqual(pedidos, ['POST']);
});

test('a resposta se perdeu e o garçom repetiu igual: um item só, e a comanda não muda de versão', async () => {
  const comanda = await loja.abrirMesa(2);
  await primeiroToqueFalha(comanda, 'resposta');
  const { versao } = (await caixa.pedir('GET', `/comandas/${comanda.id}`)).dados;

  const { comanda: nova, problema } = await tocarDeNovo(comanda, UM_LANCHE);
  assert.equal(problema, null);
  assert.equal(nova.versao, versao);
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 1]]);
});

test('a resposta se perdeu e o garçom trocou a quantidade e a observação: vale o que está na janela', async () => {
  const comanda = await loja.abrirMesa(2);
  await primeiroToqueFalha(comanda, 'resposta');
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 1]]);

  const { comanda: nova, problema } = await tocarDeNovo(comanda, { ...DOIS_LANCHES, observacao: 'Sem cebola' });
  assert.equal(problema, null);
  assert.equal(nova.itens.length, 1);
  assert.deepEqual([nova.itens[0].quantidade, nova.itens[0].observacao], [2, 'Sem cebola']);
  assert.equal(nova.totalCentavos, 6400);
});

test('o primeiro toque nem saiu do celular: o segundo lança o que está na janela', async () => {
  const comanda = await loja.abrirMesa(2);
  await primeiroToqueFalha(comanda, 'pedido');
  assert.deepEqual(await naComanda(comanda), []);

  assert.equal((await tocarDeNovo(comanda, DOIS_LANCHES)).problema, null);
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 2]]);
});

test('a internet cai de novo no meio da correção: o terceiro toque resolve', async () => {
  const comanda = await loja.abrirMesa(2);
  await primeiroToqueFalha(comanda, 'resposta');
  await assert.rejects(tocarDeNovo(comanda, DOIS_LANCHES, ['', 'pedido']), (erro) => erro.semResposta);
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 1]]);

  assert.equal((await tocarDeNovo(comanda, DOIS_LANCHES)).problema, null);
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 2]]);
});

test('enquanto isso o notebook mandou para a cozinha: igual não reclama, diferente avisa o que ficou', async () => {
  const comanda = await loja.abrirMesa(2);
  await primeiroToqueFalha(comanda, 'resposta');
  await caixa.pedir('POST', `/comandas/${comanda.id}/enviar-cozinha`);

  assert.equal((await tocarDeNovo(comanda, UM_LANCHE)).problema, null);

  const { problema, comanda: atual } = await tocarDeNovo(comanda, DOIS_LANCHES);
  assert.match(problema, /já tinha entrado como 1x Space Bacon.*já foi para a cozinha/);
  assert.equal(atual.itens[0].quantidade, 1);
  assert.deepEqual(await naComanda(comanda), [['Space Bacon 🥓', 1]]);
});

test('enquanto isso alguém removeu o item: avisa, e ele não volta sozinho', async () => {
  const comanda = await loja.abrirMesa(2);
  await loja.lancar(comanda, 'outro', COCA);
  await primeiroToqueFalha(comanda, 'resposta');
  await caixa.pedir('DELETE', `/comandas/${comanda.id}/itens/l1`);

  assert.match((await tocarDeNovo(comanda, DOIS_LANCHES)).problema, /alguém removeu/);
  assert.deepEqual(await naComanda(comanda), [['Coca 350ml 🥤', 1]]);
});

test('erro da API leva para a tela o código e os dados a mais', async () => {
  const comanda = await loja.abrirMesa(2);
  await caixa.pedir('POST', `/comandas/${comanda.id}/cancelar`);
  await assert.rejects(tocarDeNovo(comanda, UM_LANCHE), (erro) => {
    assert.equal(erro.codigo, 'COMANDA_ENCERRADA');
    assert.equal(erro.semResposta, false);
    assert.match(erro.message, /encerrada por Caixa/);
    assert.equal(erro.dados.codigo, 'COMANDA_ENCERRADA');
    return true;
  });
});
