import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { conferirLogin, criarUsuario } from '../src/servicos/usuarios.js';
import { limparBanco, prisma, rodarPrograma } from './apoio.js';

beforeEach(limparBanco);
after(() => prisma.$disconnect());

const SEED = 'scripts/seed-mesas.js';
const CRIAR_USUARIO = 'scripts/criar-usuario.js';

test('seed rodado duas vezes deixa 15 mesas, de 1 a 15', async () => {
  const primeira = await rodarPrograma(SEED);
  const segunda = await rodarPrograma(SEED);
  assert.match(primeira.tela, /criadas agora: 15\. Total no banco: 15\./);
  assert.match(segunda.tela, /criadas agora: 0\. Total no banco: 15\./);

  const mesas = await prisma.mesa.findMany({ orderBy: { numero: 'asc' } });
  assert.deepEqual(mesas.map((mesa) => mesa.numero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
});

test('seed não mexe em mesa que já foi renomeada ou desativada', async () => {
  await prisma.mesa.create({ data: { numero: 3, nome: 'Varanda', ativa: false } });
  await rodarPrograma(SEED);
  const mesa = await prisma.mesa.findUnique({ where: { numero: 3 } });
  assert.equal(mesa.nome, 'Varanda');
  assert.equal(mesa.ativa, false);
  assert.equal(await prisma.mesa.count(), 15);
});

test('criar-usuario grava a senha embaralhada e não a mostra na tela', async () => {
  const { codigo, tela } = await rodarPrograma(CRIAR_USUARIO, {
    digitado: ['Ana', 'Ana Paula', 'senha-da-ana', 'senha-da-ana'],
  });
  assert.equal(codigo, 0, tela);
  assert.doesNotMatch(tela, /senha-da-ana/);

  const usuario = await prisma.usuario.findUnique({ where: { login: 'ana' } });
  assert.equal(usuario.nome, 'Ana Paula');
  assert.match(usuario.senhaHash, /^\$2b\$12\$/);
  assert.ok(await conferirLogin('ana', 'senha-da-ana'));
});

test('criar-usuario pergunta de novo quando a resposta não serve', async () => {
  const { codigo, tela } = await rodarPrograma(CRIAR_USUARIO, {
    digitado: ['joão', 'jo', 'joao', '  ', 'João', 'curta', 'senha-do-joao', 'outra-coisa', 'senha-do-joao', 'senha-do-joao'],
  });
  assert.equal(codigo, 0, tela);
  assert.match(tela, /letras sem acento/);
  assert.match(tela, /Digite o nome/);
  assert.match(tela, /pelo menos 8 caracteres/);
  assert.match(tela, /não são iguais/);
  assert.ok(await conferirLogin('joao', 'senha-do-joao'));
});

test('login repetido: troca a senha só se a pessoa confirmar', async () => {
  await criarUsuario({ nome: 'Ana', login: 'ana', senha: 'senha-antiga' });

  await rodarPrograma(CRIAR_USUARIO, { digitado: ['ana', 'n'] });
  assert.ok(await conferirLogin('ana', 'senha-antiga'));

  await rodarPrograma(CRIAR_USUARIO, { digitado: ['ana', 's', 'senha-nova', 'senha-nova'] });
  assert.ok(await conferirLogin('ana', 'senha-nova'));
  assert.equal(await conferirLogin('ana', 'senha-antiga'), null);
  assert.equal(await prisma.usuario.count(), 1);
});

test('fechar o terminal no meio não cria usuário', async () => {
  const { codigo, tela } = await rodarPrograma(CRIAR_USUARIO, { digitado: ['ana', 'Ana', 'senha-da-ana'] });
  assert.equal(codigo, 1);
  assert.match(tela, /Cancelado\. Nada foi alterado\./);
  assert.equal(await prisma.usuario.count(), 0);
});
