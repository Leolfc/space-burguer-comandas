// A impressora deste aparelho: se ele tem uma, e como mandar um papel para ela.
// O que sai no papel está em recibo.js, e o tamanho das letras em impressao.css.

// O localStorage guarda textos neste navegador, neste aparelho. Não vai para o servidor, e continua
// aqui depois de fechar o Chrome ou trocar de usuário. Outro endereço do sistema tem outro localStorage.
const CHAVE = 'este-aparelho-imprime';

export const esteAparelhoImprime = () => localStorage.getItem(CHAVE) === 'sim';

export function definirSeImprime(sim) {
  if (sim) localStorage.setItem(CHAVE, 'sim');
  else localStorage.removeItem(CHAVE);
}

// Põe o papel no #recibo, que só aparece na impressão, e abre a janela de imprimir.
// Não esvazia o #recibo depois: o Android monta o papel com a janela já aberta, e sairia em branco.
// O navegador não conta se o papel saiu, se a pessoa cancelou ou se a impressora estava desligada.
export function imprimir(papel) {
  document.querySelector('#recibo').replaceChildren(papel);
  window.print();
}
