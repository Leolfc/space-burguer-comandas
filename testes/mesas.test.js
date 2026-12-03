import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { abrirLoja, COCA, LANCHE, limparMesas, prisma } from './apoio.js';

let loja;
let ana;

before(async () => {
  loja = await abrirLoja();
  ana = loja.ana;
});
after(() => loja.fechar());
beforeEach(limparMesas);

const listar = async () => (await ana.pedir('GET', '/mesas')).dados;

test('as mesas vêm em ordem de número, e a livre vem sem comanda', async () => {
  const criada = await prisma.mesa.create({ data: { numero: 10, nome: 'Varanda' } });
  await prisma.mesa.create({ data: { numero: 2 } });

  const mesas = await listar();
  assert.deepEqual(mesas.map(({ numero }) => numero), [2, 10]);
  assert.deepEqual(mesas[1], { id: criada.id, numero: 10, nome: 'Varanda', ativa: true, comanda: null });
});

test('a mesa ocupada mostra total, quantidade e quanto falta ir para a cozinha', async () => {
  const comanda = await loja.abrirMesa(2);
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 2 });
  await ana.pedir('POST', `/comandas/${comanda.id}/enviar-cozinha`);
  await loja.lancar(comanda, 'l2', { ...COCA, quantidade: 3 });
  await loja.lancar(comanda, 'l3', COCA);
  await ana.pedir('DELETE', `/comandas/${comanda.id}/itens/l3`);

  const [mesa] = await listar();
  // 2x Space Bacon já enviados e 3x Coca pendentes. A Coca removida não conta em nada.
  assert.deepEqual(mesa.comanda, {
    id: comanda.id,
    abertaEm: comanda.abertaEm,
    quantidadeItens: 5,
    itensParaCozinha: 3,
    totalCentavos: 2 * 3200 + 3 * 700,
  });
});

test('mesa nova: criada com ou sem nome', async () => {
  const { status, dados } = await ana.pedir('POST', '/mesas', { numero: 16, nome: '  Varanda   1 ' });
  assert.equal(status, 201);
  assert.deepEqual(dados, { id: dados.id, numero: 16, nome: 'Varanda 1', ativa: true, comanda: null });
  assert.equal((await ana.pedir('POST', '/mesas', { numero: 17 })).dados.nome, null);
});

test('número de mesa repetido é recusado, mesmo com dois aparelhos criando juntos', async () => {
  const respostas = await Promise.all([1, 2].map(() => ana.pedir('POST', '/mesas', { numero: 16 })));
  assert.deepEqual(respostas.map(({ status }) => status).sort(), [201, 409]);
  assert.equal(respostas.find(({ status }) => status === 409).dados.codigo, 'MESA_JA_EXISTE');
  assert.equal(await prisma.mesa.count(), 1);
});

test('número ou nome que não serve é recusado', async () => {
  for (const numero of [undefined, null, 0, -1, 1.5, 1000, '16', { $gt: 0 }]) {
    assert.equal((await ana.pedir('POST', '/mesas', { numero })).status, 400, `numero: ${numero}`);
  }
  assert.equal((await ana.pedir('POST', '/mesas')).status, 400);
  assert.equal((await ana.pedir('POST', '/mesas', { numero: 16, nome: 'x'.repeat(31) })).status, 400);
  assert.equal(await prisma.mesa.count(), 0);
});

test('mudar o nome não mexe no resto, e nome vazio apaga', async () => {
  const { id } = await prisma.mesa.create({ data: { numero: 2, ativa: false } });

  const comNome = await ana.pedir('PATCH', `/mesas/${id}`, { nome: 'Varanda', numero: 99 });
  assert.equal(comNome.status, 200);
  assert.deepEqual(comNome.dados, { id, numero: 2, nome: 'Varanda', ativa: false, comanda: null });

  const reativada = await ana.pedir('PATCH', `/mesas/${id}`, { ativa: true });
  assert.deepEqual([reativada.dados.nome, reativada.dados.ativa], ['Varanda', true]);

  assert.equal((await ana.pedir('PATCH', `/mesas/${id}`, { nome: ' ' })).dados.nome, null);
});

test('mesa com comanda aberta não desativa; depois de encerrada, sim', async () => {
  const comanda = await loja.abrirMesa(2);
  const desativar = () => ana.pedir('PATCH', `/mesas/${comanda.mesa.id}`, { ativa: false });

  const recusada = await desativar();
  assert.equal(recusada.status, 409);
  assert.equal(recusada.dados.codigo, 'MESA_OCUPADA');
  assert.equal((await ana.pedir('PATCH', `/mesas/${comanda.mesa.id}`, { nome: 'Varanda' })).status, 200);

  await ana.pedir('POST', `/comandas/${comanda.id}/cancelar`);
  assert.equal((await desativar()).dados.ativa, false);
});

test('mesa desativada continua na lista, com a comanda dela se houver', async () => {
  const comanda = await loja.abrirMesa(2);
  await prisma.mesa.update({ where: { numero: 2 }, data: { ativa: false } }); // as duas coisas no mesmo instante
  const [mesa] = await listar();
  assert.equal(mesa.ativa, false);
  assert.equal(mesa.comanda.id, comanda.id);
});

test('mesa que não existe responde 404, e "ativa" só aceita sim ou não', async () => {
  for (const id of ['abc', '0'.repeat(24)]) {
    assert.equal((await ana.pedir('PATCH', `/mesas/${id}`, { ativa: false })).status, 404, id);
  }
  const { id } = await prisma.mesa.create({ data: { numero: 2 } });
  assert.equal((await ana.pedir('PATCH', `/mesas/${id}`, { ativa: 'não' })).status, 400);
  assert.equal((await ana.pedir('PATCH', `/mesas/${id}`)).status, 200); // sem nada para mudar
});
