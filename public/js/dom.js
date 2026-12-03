// Ferramentas para montar a tela. Todo texto entra como texto, nunca como HTML:
// se alguém escrever <script> numa observação, aparece escrito e não roda.

// criar('li', { className: 'item' }, 'Texto', outroElemento)
// Filho vazio (null, false, '') é ignorado, o que permite escrever: pronto && criar('span', {}, 'ok')
export function criar(tag, propriedades = {}, ...filhos) {
  const elemento = Object.assign(document.createElement(tag), propriedades);
  elemento.append(...filhos.filter(Boolean)); // texto passado para append() vira texto puro
  return elemento;
}

// Troca tudo o que está dentro da caixa. Quem usa o teclado não perde o lugar:
// se o foco estava num elemento com id, volta para o novo elemento com o mesmo id.
export function trocarConteudo(caixa, elementos) {
  const idComFoco = caixa.contains(document.activeElement) ? document.activeElement.id : '';
  caixa.replaceChildren(...elementos);
  if (idComFoco) document.getElementById(idComFoco)?.focus({ preventScroll: true });
}

// Pergunta numa janela e espera: if (await confirmar('Remover?', 'Remover')) ...
export function confirmar(pergunta, textoDoSim, textoDoNao = 'Voltar') {
  return new Promise((responder) => {
    // Num form com method="dialog", o botão fecha a janela, e o "value" dele vira janela.returnValue.
    const janela = criar(
      'dialog',
      { className: 'confirmacao', ariaLabel: pergunta },
      criar(
        'form',
        { method: 'dialog' },
        criar('p', {}, pergunta),
        criar(
          'div',
          { className: 'botoes' },
          textoDoNao && criar('button', { className: 'secundario', value: 'nao' }, textoDoNao),
          criar('button', { value: 'sim' }, textoDoSim),
        ),
      ),
    );
    janela.addEventListener('close', () => {
      janela.remove();
      responder(janela.returnValue === 'sim'); // Esc fecha sem valor, então conta como "não"
    });
    document.body.append(janela);
    janela.showModal();
  });
}

// Para o que a pessoa precisa ler antes de continuar.
export const alertar = (texto) => confirmar(texto, 'Entendi', null);

// Para o que basta ver de relance. Some sozinho.
let sumir;
export function avisar(texto) {
  const aviso = document.querySelector('#aviso');
  aviso.textContent = texto;
  clearTimeout(sumir);
  sumir = setTimeout(() => (aviso.textContent = ''), 4000);
}
