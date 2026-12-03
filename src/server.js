// Liga o servidor: confere o banco e só então abre a porta.
import { criarApp } from './app.js';
import { config } from './config.js';
import { conectar, temIndiceDaTrava } from './prisma.js';

await conectar();

if (!(await temIndiceDaTrava())) {
  console.error('O banco ainda não está preparado: falta o índice que impede duas comandas na mesma mesa.');
  console.error('Rode "npx prisma db push" e ligue de novo.');
  process.exit(1);
}

const servidor = criarApp().listen(config.porta, (erro) => {
  if (erro?.code === 'EADDRINUSE') {
    console.error(`A porta ${config.porta} já está em uso. O sistema já está aberto em outro terminal?`);
    process.exit(1);
  }
  if (erro) throw erro;
  console.log(`Comandas no ar: http://localhost:${servidor.address().port}`);
});
