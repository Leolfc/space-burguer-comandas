// A conexão com o banco. O projeto inteiro usa esta mesma, criada uma vez só.
import { PrismaClient } from '@prisma/client';
import { config } from './config.js';

export const prisma = new PrismaClient({ datasourceUrl: config.databaseUrl });

// O texto tem o formato de um id do MongoDB? Confira antes de buscar com um id que veio de fora:
// com "abc", o Prisma lança um erro, e a resposta seria "algo deu errado" em vez de "não existe".
export function ehId(texto) {
  return typeof texto === 'string' && /^[0-9a-f]{24}$/.test(texto);
}

// Primeiro passo do servidor e dos scripts. Se o banco não responde, explica e para.
export async function conectar() {
  console.log('Conectando ao banco de dados...');
  try {
    await prisma.$runCommandRaw({ ping: 1 });
  } catch (erro) {
    console.error('\nNão consegui falar com o banco de dados. Confira nesta ordem:');
    console.error('1. Este computador está com internet?');
    console.error('2. O endereço dele está liberado no site do Atlas, em "Network Access"?');
    console.error('3. A DATABASE_URL está certa (usuário, senha e nome do banco)?');
    console.error(`\nDetalhe técnico: ${erro.message.trim()}`);
    process.exit(1);
  }
}

// A regra "uma comanda aberta por mesa" depende do índice único de travaMesa.
// Se ele não existir, nada dá erro: a proteção só some. Por isso o servidor confere ao ligar.
export async function temIndiceDaTrava() {
  try {
    const resposta = await prisma.$runCommandRaw({ listIndexes: 'Comanda' });
    return resposta.cursor.firstBatch.some(
      (indice) => indice.unique && JSON.stringify(indice.key) === '{"travaMesa":1}',
    );
  } catch (erro) {
    if (erro.message.includes('NamespaceNotFound')) return false; // a coleção ainda não existe
    throw erro;
  }
}
