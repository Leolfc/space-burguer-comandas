import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ErroHttp } from '../erros.js';
import { arrumarLogin, conferirLogin } from '../servicos/usuarios.js';

// Freia quem tenta adivinhar senha: 10 erros em 15 minutos.
// Conta por login + endereço, porque todos os aparelhos da loja saem para a internet com o
// mesmo endereço. Contando só por ele, um garçom errando a senha travaria os outros.
const limitarErrosDeSenha = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true, // quem acerta não gasta tentativa
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)} ${arrumarLogin(req.body?.login)}`,
  legacyHeaders: false,
  handler: (req, res, next) => {
    next(new ErroHttp(429, 'MUITAS_TENTATIVAS', 'Muitas senhas erradas. Espere 15 minutos e tente de novo.'));
  },
});

// O express-session é antigo e avisa o fim com callback. Isto permite usar await com ele.
const esperar = (acao) => new Promise((ok, falhou) => acao((erro) => (erro ? falhou(erro) : ok())));

// A única rota da API que funciona sem login.
export const rotaDeLogin = Router();

rotaDeLogin.post('/login', limitarErrosDeSenha, async (req, res) => {
  const usuario = await conferirLogin(req.body?.login, req.body?.senha);
  // A mesma resposta para login errado e senha errada, para não revelar quais logins existem.
  if (!usuario) throw new ErroHttp(401, 'LOGIN_INVALIDO', 'Login ou senha incorretos.');

  // Número de sessão novo a cada login: um número que já existia antes não ganha acesso.
  await esperar((pronto) => req.session.regenerate(pronto));
  req.session.usuarioId = usuario.id;
  res.json({ usuario: { id: usuario.id, nome: usuario.nome } });
});

// Estas exigem login (ver a ordem em app.js).
export const rotasDeSessao = Router();

rotasDeSessao.post('/logout', async (req, res) => {
  await esperar((pronto) => req.session.destroy(pronto));
  res.status(204).end();
});

rotasDeSessao.get('/eu', (req, res) => {
  res.json({ usuario: req.usuario });
});
