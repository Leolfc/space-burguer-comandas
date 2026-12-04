// Adicionar, mudar o nome, desativar e reativar mesas. Não existe apagar, por causa do histórico.
// No fim da página, a opção "Este aparelho imprime".
import './topo.js';
import { LIMITE_DO_NOME_DA_MESA, LIMITE_DO_NUMERO_DA_MESA } from '../../compartilhado/regras.js';
import { api } from './api.js';
import { alertar, avisar, confirmar, criar } from './dom.js';
import { definirSeImprime, esteAparelhoImprime } from './impressao.js';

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

// Uma linha por mesa: o número, o nome (que se salva sozinho) e o botão de desativar ou reativar.
function desenharMesa(mesa) {
  const nome = criar('input', {
    value: mesa.nome ?? '',
    placeholder: 'Sem nome',
    maxLength: LIMITE_DO_NOME_DA_MESA,
    ariaLabel: `Nome da mesa ${mesa.numero}`,
    autocomplete: 'off',
    enterKeyHint: 'done', // a tecla Enter do celular aparece como "Concluído"
    onchange: salvarNome, // o "change" acontece ao sair do campo ou no Enter, e só se o texto mudou
  });
  const botao = mesa.ativa
    ? criar('button', { className: 'discreto', onclick: desativar }, 'Desativar')
    : criar('button', { className: 'secundario', onclick: () => mudarAtiva(true) }, 'Reativar');
  const linha = criar(
    'li',
    { className: mesa.ativa ? 'editar-mesa' : 'editar-mesa desativada' },
    criar('strong', {}, `Mesa ${mesa.numero}`, !mesa.ativa && criar('small', {}, 'desativada')),
    nome,
    botao,
  );
  let nomeSalvo = nome.value; // o último que o servidor confirmou

  // Não redesenha a linha. Quem muda o nome e toca direto em "Desativar" já está com a pergunta
  // aberta quando esta resposta chega, e a linha que fez a pergunta precisa continuar na tela.
  async function salvarNome() {
    const digitado = nome.value;
    try {
      const salva = await api('PATCH', `/mesas/${mesa.id}`, { nome: digitado });
      nomeSalvo = salva.nome ?? '';
      avisar(`Nome da Mesa ${mesa.numero} salvo`);
    } catch (erro) {
      alertar(`O nome da Mesa ${mesa.numero} não foi salvo. ${erro.message}`);
    }
    // Deu certo: mostra como ficou gravado, sem espaços sobrando. Deu errado: volta ao anterior.
    // Se a pessoa já está digitando outro nome, não mexe.
    if (nome.value === digitado) nome.value = nomeSalvo;
  }

  async function desativar() {
    const pergunta = `Desativar a Mesa ${mesa.numero}? Ela some da tela de mesas. O histórico dela continua, e dá para reativar aqui.`;
    if (await confirmar(pergunta, 'Desativar')) mudarAtiva(false);
  }

  // Troca só esta linha, para não apagar um nome que esteja sendo digitado em outra.
  async function mudarAtiva(ativa) {
    try {
      linha.replaceWith(desenharMesa(await api('PATCH', `/mesas/${mesa.id}`, { ativa })));
      avisar(`Mesa ${mesa.numero} ${ativa ? 'reativada' : 'desativada'}`);
    } catch (erro) {
      alertar(erro.message);
    }
  }
  return linha;
}

// ---------- Este aparelho imprime ----------

// Não passa pelo servidor: é uma escolha deste aparelho, guardada nele.
const caixaImprime = document.querySelector('#imprime');
caixaImprime.checked = esteAparelhoImprime();
caixaImprime.addEventListener('change', () => {
  definirSeImprime(caixaImprime.checked);
  avisar(caixaImprime.checked ? 'Este aparelho imprime' : 'Este aparelho não imprime mais');
});
