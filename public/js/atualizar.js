// Mantém a tela em dia com o que os outros aparelhos fazem, e avisa quando a conexão cai.
import { ErroDaApi } from './api.js';
import { hora } from './formatar.js';

const INTERVALO = 5000; // em milissegundos

// "buscar" vai ao servidor e mostra o resultado. Começa na hora e se repete sozinha.
// Devolve "agora", para buscar sem esperar a vez, e "parar".
export function atualizarSempre(buscar) {
  const faixa = document.querySelector('#conexao');
  let dadosDas = null; // quando chegou a última resposta boa
  let proxima;
  let buscando = false;
  let parado = false;

  async function agora() {
    clearTimeout(proxima);
    if (buscando || parado || document.hidden) return; // com a aba escondida, fica em pausa

    buscando = true;
    try {
      await buscar();
      dadosDas = new Date();
      faixa.textContent = '';
    } catch (erro) {
      faixa.textContent = explicar(erro, dadosDas);
    }
    buscando = false;

    // Só marca a próxima quando esta termina. Com setInterval, uma rede lenta empilharia pedidos.
    if (!parado) proxima = setTimeout(agora, INTERVALO);
  }

  document.addEventListener('visibilitychange', agora); // a aba voltou a aparecer
  window.addEventListener('online', agora); // a internet voltou
  window.addEventListener('pageshow', (evento) => evento.persisted && agora()); // chegou pelo botão "voltar"
  agora();

  return {
    agora,
    parar() {
      parado = true;
      clearTimeout(proxima);
    },
  };
}

function explicar(erro, dadosDas) {
  if (!(erro instanceof ErroDaApi)) {
    console.error(erro); // defeito no código da tela: o detalhe aparece no console (F12)
    return 'Algo deu errado nesta tela. Recarregue a página.';
  }
  if (!erro.semResposta) return erro.message;
  return dadosDas ? `Sem conexão. Dados das ${hora(dadosDas)}.` : 'Sem conexão. Tentando de novo...';
}
