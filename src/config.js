// Lê a configuração uma vez só, quando o programa começa.
// Neste computador ela vem do arquivo .env; no EasyPanel, das variáveis do painel.
import { existsSync } from 'node:fs';

const arquivoEnv = new URL('../.env', import.meta.url);

// Nos testes o .env é ignorado de propósito, para nunca encostar no banco de verdade.
if (process.env.NODE_ENV !== 'test' && existsSync(arquivoEnv)) {
  process.loadEnvFile(arquivoEnv);
}

const { DATABASE_URL, SESSION_SECRET, PORT, NODE_ENV } = process.env;

const problemas = [];
if (!DATABASE_URL) problemas.push('falta DATABASE_URL');
if (!SESSION_SECRET) problemas.push('falta SESSION_SECRET');
else if (SESSION_SECRET.length < 32) problemas.push('SESSION_SECRET precisa de pelo menos 32 caracteres');

if (problemas.length > 0) {
  // Só os nomes aparecem. O valor de uma variável nunca vai para a tela.
  console.error(`Configuração incompleta: ${problemas.join('; ')}. Veja o .env.example.`);
  process.exit(1);
}

export const config = {
  databaseUrl: DATABASE_URL,
  sessionSecret: SESSION_SECRET,
  porta: PORT ? Number(PORT) : 3000,
  // No EasyPanel, NODE_ENV=production. Muda duas coisas, explicadas em app.js.
  emProducao: NODE_ENV === 'production',
};
