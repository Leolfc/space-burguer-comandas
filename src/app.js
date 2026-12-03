// Monta o servidor. A ordem importa: cada pedido passa por estes passos de cima para baixo.
import path from 'node:path';
import MongoStore from 'connect-mongo';
import express from 'express';
import session from 'express-session';
import { config } from './config.js';
import { ErroHttp, responderErro } from './erros.js';
import { exigirLogin } from './middlewares/exigir-login.js';
import { rotaDeLogin, rotasDeSessao } from './rotas/autenticacao.js';
import { rotasDoCardapio } from './rotas/cardapio.js';
import { rotasDasComandas } from './rotas/comandas.js';
import { rotasDasMesas } from './rotas/mesas.js';

const DOZE_HORAS = 12 * 60 * 60; // em segundos: um turno

export function criarApp() {
  const app = express();
  app.disable('x-powered-by');

  // No EasyPanel, um proxy recebe o acesso HTTPS e repassa para cá. Sem esta linha, o Express
  // acharia que todo mundo é o proxy e que não há HTTPS, e não criaria o cookie de login.
  if (config.emProducao) app.set('trust proxy', 1);

  // 1. Cabeçalhos de segurança: o navegador só aceita scripts e estilos que venham daqui.
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });

  // 2. Páginas, estilos e scripts. São públicos porque não têm dado nenhum: os dados vêm da API.
  app.use(express.static(path.join(import.meta.dirname, '../public')));
  app.use('/compartilhado', express.static(path.join(import.meta.dirname, '../compartilhado'))); // as telas usam as mesmas contas

  // 3. API: nada fica guardado no navegador, o corpo é JSON e o cookie diz quem é a pessoa.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', express.json());
  app.use('/api', criarSessao());

  app.use('/api', rotaDeLogin);
  app.use('/api', exigirLogin); // DAQUI PARA BAIXO, SÓ COM LOGIN. Rota nova entra depois desta linha.
  app.use('/api', rotasDeSessao);
  app.use('/api', rotasDoCardapio);
  app.use('/api', rotasDasMesas);
  app.use('/api', rotasDasComandas);

  app.use('/api', () => {
    throw new ErroHttp(404, 'ROTA_INEXISTENTE', 'Este endereço não existe.');
  });

  // 4. Todo erro dos passos acima termina aqui.
  app.use(responderErro);

  return app;
}

function criarSessao() {
  return session({
    name: 'comandas',
    secret: config.sessionSecret, // assina o cookie; se alguém alterar o número, ele é recusado
    resave: false,
    saveUninitialized: false, // quem não entrou não ocupa espaço no banco
    store: MongoStore.create({
      mongoUrl: config.databaseUrl,
      collectionName: 'sessoes',
      // Sem isto, cada pedido empurraria o vencimento para a frente e gravaria no banco.
      // Assim o login vale 12 horas contadas de quando a pessoa entrou.
      touchAfter: DOZE_HORAS,
    }),
    cookie: {
      maxAge: DOZE_HORAS * 1000,
      httpOnly: true, // nenhum script da página consegue ler
      sameSite: 'lax', // outro site não consegue usar o login daqui
      secure: config.emProducao, // em produção, só viaja por HTTPS
    },
  });
}
