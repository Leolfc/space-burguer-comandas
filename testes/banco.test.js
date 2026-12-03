import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { limparBanco, prisma, rodarPrograma } from './apoio.js';

beforeEach(limparBanco);
after(() => prisma.$disconnect());

test('travaMesa: o banco recusa a segunda comanda aberta na mesma mesa', async () => {
  const mesa = await prisma.mesa.create({ data: { numero: 2 } });
  const abrir = () =>
    prisma.comanda.create({ data: { mesaId: mesa.id, travaMesa: `aberta:${mesa.id}`, abertaPor: 'Ana' } });

  const tentativas = await Promise.allSettled(Array.from({ length: 10 }, abrir));
  const recusadas = tentativas.filter((tentativa) => tentativa.status === 'rejected');
  assert.equal(recusadas.length, 9);
  for (const { reason } of recusadas) assert.equal(reason.code, 'P2002'); // "valor repetido"
  assert.equal(await prisma.comanda.count(), 1);
});

test('item novo nasce sem via da cozinha, e a marcação fica guardada', async () => {
  const mesa = await prisma.mesa.create({ data: { numero: 2 } });
  const item = {
    linhaId: 'a1',
    itemId: 'id-no-site',
    nome: 'Space Bacon',
    tipo: 'HAMBURGUER',
    precoCentavos: 3200,
    quantidade: 1,
    adicionais: [{ adicionalId: 'id-no-site', nome: 'Bacon', precoCentavos: 900, quantidade: 1 }],
    pontoCarne: 'AO_PONTO',
    lancadoEm: new Date(),
    lancadoPor: 'Ana',
  };
  const enviadoEm = new Date();
  const { id } = await prisma.comanda.create({
    data: {
      mesaId: mesa.id,
      travaMesa: `aberta:${mesa.id}`,
      abertaPor: 'Ana',
      itens: [item, { ...item, linhaId: 'a2', viaCozinha: 1, enviadoEm, enviadoPor: 'Caixa' }],
    },
  });

  const { itens, versao, status } = await prisma.comanda.findUnique({ where: { id } });
  assert.equal(versao, 1);
  assert.equal(status, 'ABERTA');
  assert.deepEqual([itens[0].viaCozinha, itens[0].enviadoEm, itens[0].enviadoPor], [null, null, null]);
  assert.deepEqual([itens[1].viaCozinha, itens[1].enviadoEm, itens[1].enviadoPor], [1, enviadoEm, 'Caixa']);
});

test('sem o índice de travaMesa, o servidor não liga e diz o que fazer', async () => {
  const bancoVazio = process.env.DATABASE_URL.replace('comandas_teste', 'banco_vazio');
  const { codigo, tela } = await rodarPrograma('src/server.js', { ambiente: { DATABASE_URL: bancoVazio } });
  assert.equal(codigo, 1);
  assert.match(tela, /npx prisma db push/);
});

test('configuração errada mostra o nome da variável, nunca o valor', async () => {
  const semBanco = await rodarPrograma('src/server.js', { ambiente: { DATABASE_URL: '' } });
  assert.equal(semBanco.codigo, 1);
  assert.match(semBanco.tela, /falta DATABASE_URL/);

  const segredoCurto = await rodarPrograma('src/server.js', { ambiente: { SESSION_SECRET: 'curtinho' } });
  assert.equal(segredoCurto.codigo, 1);
  assert.match(segredoCurto.tela, /SESSION_SECRET precisa de pelo menos 32/);
  assert.doesNotMatch(segredoCurto.tela, /curtinho/);

  const semSite = await rodarPrograma('src/server.js', { ambiente: { SITE_PRINCIPAL_URL: '' } });
  assert.equal(semSite.codigo, 1);
  assert.match(semSite.tela, /falta SITE_PRINCIPAL_URL/);

  const siteErrado = await rodarPrograma('src/server.js', { ambiente: { SITE_PRINCIPAL_URL: 'loja.exemplo' } });
  assert.equal(siteErrado.codigo, 1);
  assert.match(siteErrado.tela, /SITE_PRINCIPAL_URL precisa ser um endereço completo/);
  assert.doesNotMatch(siteErrado.tela, /loja\.exemplo/);
});

test('banco fora do ar: explica o que conferir e não mostra a senha dele', async () => {
  const { codigo, tela } = await rodarPrograma('src/server.js', {
    ambiente: { DATABASE_URL: 'mongodb://usuario:senha-do-banco@127.0.0.1:1/comandas?serverSelectionTimeoutMS=500' },
  });
  assert.equal(codigo, 1);
  assert.match(tela, /Network Access/);
  assert.doesNotMatch(tela, /senha-do-banco/);
});
