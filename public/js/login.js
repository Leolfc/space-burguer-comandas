import { api } from './api.js';

const campoLogin = document.querySelector('#login');
const campoSenha = document.querySelector('#senha');
const botaoEntrar = document.querySelector('#entrar');
const avisoDeErro = document.querySelector('#erro');

document.querySelector('#formulario').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  avisoDeErro.textContent = '';
  botaoEntrar.disabled = true; // evita dois envios num toque duplo

  try {
    await api('POST', '/login', { login: campoLogin.value, senha: campoSenha.value });
    location.replace('/');
  } catch (erro) {
    avisoDeErro.textContent = erro.message;
    botaoEntrar.disabled = false;
    campoSenha.select();
  }
});

// Quem já entrou e abre esta página de novo vai direto para as mesas.
api('GET', '/eu').then(() => location.replace('/')).catch(() => {});
