// Tela inicial. Por enquanto só mostra quem entrou; a grade de mesas vem na Etapa 4.
import { api } from './api.js';

const avisoDeErro = document.querySelector('#erro');

async function mostrarUsuario() {
  try {
    const { usuario } = await api('GET', '/eu');
    document.querySelector('#usuario').textContent = usuario.nome;
  } catch (erro) {
    avisoDeErro.textContent = erro.message;
  }
}

document.querySelector('#sair').addEventListener('click', async () => {
  try {
    await api('POST', '/logout');
    location.replace('/login.html');
  } catch (erro) {
    avisoDeErro.textContent = erro.message;
  }
});

mostrarUsuario();
