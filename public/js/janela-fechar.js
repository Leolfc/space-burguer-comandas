// A janela de fechar a comanda: mostra o total e pergunta a forma de pagamento.
import { contarUnidades, faltaIrParaCozinha } from '../../compartilhado/regras.js';
import { api } from './api.js';
import { alertar } from './dom.js';
import { emReais, nomeDaMesa, plural } from './formatar.js';

const janela = document.querySelector('#janela-fechar');
const formulario = document.querySelector('#formulario-fechar');
const avisoDeErro = document.querySelector('#fechar-erro');
const botaoConfirmar = document.querySelector('#fechar-confirmar');

let tela; // o que a tela da comanda empresta para esta janela (ver comanda.js)
let mostrada; // a comanda que a janela está mostrando

export function prepararJanelaDeFechar(telaDaComanda) {
  tela = telaDaComanda;
}

export function abrirParaFechar(comanda) {
  formulario.reset();
  avisoDeErro.textContent = '';
  mostrar(comanda);
  janela.showModal();
}

export const desistirDeFechar = () => janela.close();

// A janela não acompanha a atualização automática. O valor que o caixa está cobrando fica parado,
// e a versão que vai no pedido é a deste valor. Se a comanda mudou, o servidor recusa e mostra a nova.
function mostrar(comanda) {
  mostrada = comanda;
  const pendentes = contarUnidades(comanda.itens.filter(faltaIrParaCozinha));
  document.querySelector('#fechar-titulo').textContent = `Fechar ${nomeDaMesa(comanda.mesa)}`;
  document.querySelector('#fechar-total').textContent = emReais(comanda.totalCentavos);
  document.querySelector('#fechar-pendentes').textContent =
    pendentes > 0 ? `${plural(pendentes, 'item ainda não foi', 'itens ainda não foram')} para a cozinha.` : '';
}

formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  avisoDeErro.textContent = '';
  botaoConfirmar.disabled = true;
  try {
    const comanda = await api('POST', `/comandas/${tela.comandaId}/fechar`, {
      versao: mostrada.versao,
      formaPagamento: formulario.elements.pagamento.value,
    });
    tela.receber(comanda); // a tela vê que está fechada e fecha esta janela
  } catch (erro) {
    reagir(erro);
  }
  botaoConfirmar.disabled = false;
});

function reagir(erro) {
  if (erro.codigo === 'COMANDA_MUDOU') {
    mostrar(erro.dados.comanda);
    tela.receber(erro.dados.comanda);
    avisoDeErro.textContent = erro.message;
  } else if (erro.codigo === 'COMANDA_ENCERRADA') {
    // Outro aparelho fechou, ou foi este mesmo, num toque que perdeu a resposta.
    janela.close();
    tela.atualizarAgora();
    alertar(erro.message);
  } else if (erro.semResposta) {
    avisoDeErro.textContent = 'Sem resposta do servidor. Não sei se fechou. Pode tocar de novo, não fecha duas vezes.';
  } else {
    avisoDeErro.textContent = erro.message;
  }
}

document.querySelector('#fechar-voltar').addEventListener('click', () => janela.close());
