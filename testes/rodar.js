// npm test: liga um MongoDB temporário neste computador, prepara as coleções nele e roda os testes.
// Não lê o .env e nunca encosta no banco de verdade.
// Para rodar um arquivo só: npm test testes/login.test.js
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

const raiz = path.join(import.meta.dirname, '..');

console.log('Ligando o MongoDB temporário. Na primeira vez ele é baixado (cerca de 780 MB).');
// "ReplSet" porque as transações do MongoDB só funcionam assim, e o Atlas também é assim.
const banco = await MongoMemoryReplSet.create({ replSet: { count: 1 } });

const ambiente = {
  ...process.env,
  NODE_ENV: 'test',
  TZ: 'UTC', // o horário do servidor no EasyPanel, para erro de fuso aparecer aqui
  DATABASE_URL: banco.getUri('comandas_teste'),
  SITE_PRINCIPAL_URL: 'http://127.0.0.1:1', // ninguém responde aqui; cada teste liga o seu site de mentira
  SESSION_SECRET: 'segredo de mentira, usado somente nos testes',
  PORT: '0', // 0 = qualquer porta livre
};

let codigoDeSaida = 1;
try {
  prepararColecoes();
  codigoDeSaida = await rodarTestes();
} finally {
  await banco.stop();
}
process.exit(codigoDeSaida);

// Faz o "prisma db push" no banco temporário. Roda a partir da pasta temporária do Windows porque
// o Prisma lê sozinho o .env da pasta em que está, e o seu .env aponta para o banco de verdade.
function prepararColecoes() {
  const prisma = path.join(raiz, 'node_modules/prisma/build/index.js');
  const schema = path.join(raiz, 'prisma/schema.prisma');
  execFileSync(process.execPath, [prisma, 'db', 'push', '--skip-generate', '--schema', schema], {
    cwd: tmpdir(),
    env: ambiente,
  });
}

// Um arquivo por vez, porque todos usam o mesmo banco temporário.
function rodarTestes() {
  const pedidos = process.argv.slice(2);
  const arquivos = pedidos.length > 0 ? pedidos : ['testes/*.test.js'];
  return new Promise((ok) => {
    spawn(process.execPath, ['--test', '--test-concurrency=1', ...arquivos], {
      cwd: raiz,
      env: ambiente,
      stdio: 'inherit',
    }).on('exit', (codigo) => ok(codigo ?? 1));
  });
}
