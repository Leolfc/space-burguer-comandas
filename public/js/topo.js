// A barra do alto, igual em várias telas: quem entrou e o botão Sair.
// Basta importar: import './topo.js';
import { api } from './api.js';
import { alertar } from './dom.js';

document.querySelector('#sair').addEventListener('click', async () => {
  try {
    await api('POST', '/logout');
    location.replace('/login.html');
  } catch (erro) {
    alertar(erro.message);
  }
});

// Se falhar, só o nome fica faltando. Quem avisa que a conexão caiu é a própria tela.
api('GET', '/eu')
  .then(({ usuario }) => (document.querySelector('#usuario').textContent = usuario.nome))
  .catch(() => {});
