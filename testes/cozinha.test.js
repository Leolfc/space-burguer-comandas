import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { abrirLoja, COCA, LANCHE, limparMesas, prisma } from './apoio.js';

let loja;
let ana;
let caixa;
let comanda;

before(async () => {
  loja = await abrirLoja();
  ({ ana, caixa } = loja);
});
after(() => loja.fechar());
beforeEach(async () => {
  await limparMesas();
  comanda = await loja.abrirMesa(2);
});

const enviar = (aparelho = caixa) => aparelho.pedir('POST', `/comandas/${comanda.id}/enviar-cozinha`);
const ler = async () => (await ana.pedir('GET', `/comandas/${comanda.id}`)).dados;
const editar = (linhaId, pedido) => ana.pedir('PUT', `/comandas/${comanda.id}/itens/${linhaId}`, pedido);
const remover = (linhaId) => ana.pedir('DELETE', `/comandas/${comanda.id}/itens/${linhaId}`);
const vias = (dados) => Object.fromEntries(dados.itens.map(({ linhaId, viaCozinha }) => [linhaId, viaCozinha]));

test('dois itens saem na via 1, com quem e quando; o próximo sai sozinho na via 2', async () => {
  await loja.lancar(comanda, 'l1', LANCHE);
  const antes = await loja.lancar(comanda, 'l2', COCA);
  assert.deepEqual(vias(antes), { l1: null, l2: null });

  const primeira = await enviar();
  assert.equal(primeira.status, 200);
  assert.deepEqual(vias(primeira.dados), { l1: 1, l2: 1 });
  assert.equal(primeira.dados.versao, antes.versao + 1);
  for (const item of primeira.dados.itens) {
    assert.equal(item.enviadoPor, 'Caixa');
    assert.equal(item.lancadoPor, 'Ana');
    assert.ok(Math.abs(Date.now() - new Date(item.enviadoEm)) < 10_000, item.enviadoEm);
  }

  await loja.lancar(comanda, 'l3', COCA);
  const segunda = await enviar();
  assert.deepEqual(vias(segunda.dados), { l1: 1, l2: 1, l3: 2 });
  assert.deepEqual(segunda.dados.itens[0], primeira.dados.itens[0], 'a via 2 mexeu num item da via 1');
});

test('sem item pendente, não há o que enviar', async () => {
  const vazia = await enviar();
  assert.equal(vazia.status, 409);
  assert.equal(vazia.dados.codigo, 'NADA_PARA_ENVIAR');

  await loja.lancar(comanda, 'l1', LANCHE);
  await enviar();
  const { versao } = await ler();
  assert.equal((await enviar()).dados.codigo, 'NADA_PARA_ENVIAR');
  assert.equal((await ler()).versao, versao, 'um envio recusado mudou a comanda');
});

test('dois aparelhos pedem a via juntos: um leva os itens, o outro não leva nada', async () => {
  for (let rodada = 1; rodada <= 10; rodada++) {
    await loja.lancar(comanda, `l${rodada}`, LANCHE);
    const respostas = await Promise.all([enviar(ana), enviar(caixa)]);
    assert.deepEqual(respostas.map(({ status }) => status).sort(), [200, 409], `rodada ${rodada}`);
    assert.equal(respostas.find(({ status }) => status === 409).dados.codigo, 'NADA_PARA_ENVIAR');
    assert.equal(vias(await ler())[`l${rodada}`], rodada, 'a via pulou ou repetiu um número');
  }
});

// O que sai no papel é o que veio na resposta do envio. Se o banco disser que um item saiu na
// via 3, ele tem que estar na resposta da via 3. Senão, a cozinha nunca fica sabendo dele.
test('item lançado junto com o envio sai nessa via ou continua pendente, nunca some', async () => {
  const impressos = {}; // linhaId: número da via em que saiu
  for (let rodada = 1; rodada <= 10; rodada++) {
    await loja.lancar(comanda, `antes${rodada}`, LANCHE);
    const [envio] = await Promise.all([enviar(), loja.lancar(comanda, `junto${rodada}`, COCA)]);
    assert.equal(envio.status, 200);
    const estaVia = Math.max(...envio.dados.itens.map((item) => item.viaCozinha));
    for (const item of envio.dados.itens) {
      if (item.viaCozinha === estaVia) impressos[item.linhaId] = estaVia;
    }
  }

  const noBanco = await ler();
  assert.equal(noBanco.itens.length, 20);
  for (const { linhaId, viaCozinha } of noBanco.itens) {
    assert.equal(viaCozinha, impressos[linhaId] ?? null, linhaId);
  }
});

test('item enviado: aumentar, trocar o ponto, a observação ou os adicionais é recusado', async () => {
  const enviado = { ...LANCHE, quantidade: 3, adicionais: [{ adicionalId: 'bacon', quantidade: 1 }] };
  await loja.lancar(comanda, 'l1', enviado);
  const { dados: antes } = await enviar();

  const mudancas = [
    { quantidade: 4 },
    { pontoCarne: 'BEM_PASSADO' },
    { observacao: 'Sem cebola' },
    { adicionais: [] },
    { adicionais: [{ adicionalId: 'bacon', quantidade: 2 }] },
    { adicionais: [{ adicionalId: 'queijo', quantidade: 1 }] },
    { quantidade: 1, pontoCarne: 'BEM_PASSADO' }, // diminuir não dá carona a outra mudança
  ];
  for (const mudanca of mudancas) {
    const { status, dados } = await editar('l1', { ...enviado, ...mudanca });
    assert.equal(status, 409, JSON.stringify(mudanca));
    assert.equal(dados.codigo, 'ITEM_JA_ENVIADO');
  }
  assert.deepEqual(await ler(), antes);
});

test('item enviado: diminuir e remover funcionam, e ele continua marcado com a via', async () => {
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 3 });
  await enviar();

  const menor = await editar('l1', { ...LANCHE, quantidade: 1 });
  assert.equal(menor.status, 200);
  assert.deepEqual([menor.dados.itens[0].quantidade, menor.dados.itens[0].viaCozinha], [1, 1]);
  assert.equal(menor.dados.totalCentavos, 3200);

  const semItem = await remover('l1');
  assert.equal(semItem.status, 200);
  assert.deepEqual(semItem.dados.itens, []);
});

test('item removido antes do envio não sai na via', async () => {
  await loja.lancar(comanda, 'l1', LANCHE);
  await loja.lancar(comanda, 'l2', COCA);
  await remover('l1');

  assert.deepEqual(vias((await enviar()).dados), { l2: 1 });
  const { itens } = await prisma.comanda.findUnique({ where: { id: comanda.id } });
  assert.equal(itens[0].viaCozinha, null);
});

test('o número da via não se repete, nem quando a via anterior foi toda removida', async () => {
  await loja.lancar(comanda, 'l1', LANCHE);
  await enviar();
  await remover('l1');
  await loja.lancar(comanda, 'l2', LANCHE);
  assert.deepEqual(vias((await enviar()).dados), { l2: 2 });
});

test('comanda encerrada não envia, mesmo com item pendente', async () => {
  const { versao } = await loja.lancar(comanda, 'l1', COCA);
  await caixa.pedir('POST', `/comandas/${comanda.id}/fechar`, { versao, formaPagamento: 'PIX' });

  const { status, dados } = await enviar();
  assert.equal(status, 409);
  assert.equal(dados.codigo, 'COMANDA_ENCERRADA');
  assert.deepEqual(vias(await ler()), { l1: null });
});
