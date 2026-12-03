// Adicionar, mudar o nome, desativar e reativar mesas. Não existe apagar, por causa do histórico.
import './topo.js';
import { LIMITE_DO_NOME_DA_MESA, LIMITE_DO_NUMERO_DA_MESA } from '../../compartilhado/regras.js';
import { api } from './api.js';
import { alertar, avisar, criar } from './dom.js';

const formulario = document.querySelector('#nova-mesa');
const campoNumero = document.querySelector('#numero');
const campoNome = document.querySelector('#nome');
const avisoDeErro = document.querySelector('#erro');
const lista = document.querySelector('#mesas');

campoNumero.max = LIMITE_DO_NUMERO_DA_MESA;
campoNome.maxLength = LIMITE_DO_NOME_DA_MESA;
listar();

async function listar() {
  try {
    const mesas = await api('GET', '/mesas');
    lista.replaceChildren(...mesas.map(desenharMesa));
    campoNumero.value = Math.max(0, ...mesas.map((mesa) => mesa.numero)) + 1; // sugere o próximo
  } catch (erro) {
    avisoDeErro.textContent = erro.message;
  }
}

formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  avisoDeErro.textContent = '';
  const botao = evento.submitter;
  botao.disabled = true;
  try {
    // O valor de um input é sempre texto, e o servidor espera número.
    const mesa = await api('POST', '/mesas', { numero: Number(campoNumero.value), nome: campoNome.value });
    formulario.reset();
    avisar(`Mesa ${mesa.numero} criada`);
    await listar();
  } catch (erro) {
    avisoDeErro.textContent = erro.message;
  }
  botao.disabled = false;
});

// Cada mesa é um formulário pequeno: dá para salvar o nome com Enter.
function desenharMesa(mesa) {
  const nome = criar('input', {
    value: mesa.nome ?? '',
    placeholder: 'Sem nome',
    maxLength: LIMITE_DO_NOME_DA_MESA,
    ariaLabel: `Nome da mesa ${mesa.numero}`,
    autocomplete: 'off',
  });
  const linha = criar(
    'li',
    { className: mesa.ativa ? '' : 'desativada' },
    criar(
      'form',
      {
        className: 'editar-mesa',
        onsubmit: (evento) => {
          evento.preventDefault();
          mudar({ nome: nome.value }, 'Nome salvo');
        },
      },
      criar('strong', {}, `Mesa ${mesa.numero}`, !mesa.ativa && criar('small', {}, ' desativada')),
      nome,
      criar('button', { className: 'secundario' }, 'Salvar nome'),
      criar(
        'button',
        {
          type: 'button', // sem isto, todo botão dentro de um form envia o form
          className: 'secundario',
          onclick: () => mudar({ ativa: !mesa.ativa }, mesa.ativa ? 'Mesa desativada' : 'Mesa reativada'),
        },
        mesa.ativa ? 'Desativar' : 'Reativar',
      ),
    ),
  );

  // Troca só esta linha, para não apagar um nome que esteja sendo digitado em outra.
  async function mudar(mudanca, mensagem) {
    try {
      linha.replaceWith(desenharMesa(await api('PATCH', `/mesas/${mesa.id}`, mudanca)));
      avisar(mensagem);
    } catch (erro) {
      alertar(erro.message);
    }
  }
  return linha;
}
