// Lança um item novo, mesmo que a internet caia no meio. Fica fora da janela para dar para testar.
import { api } from './api.js';

// Devolve a comanda e, se algo não saiu como a pessoa pediu, um "problema" para ela ler.
// "repetindo" quer dizer que esta mesma janela já tentou antes e não deu certo.
export async function lancarItem(comandaId, linhaId, { itemId, escolhas, repetindo }) {
  const comanda = await api('POST', `/comandas/${comandaId}/itens`, { linhaId, itemId, ...escolhas });
  if (!repetindo) return { comanda, problema: null };

  // A tentativa anterior pode ter gravado sem a resposta chegar aqui. Nesse caso o servidor
  // reconheceu o linhaId e devolveu a linha como estava, com as escolhas de antes.
  const gravado = comanda.itens.find((item) => item.linhaId === linhaId);
  if (!gravado) {
    return { comanda, problema: 'O item já tinha entrado, e alguém removeu. Se ainda quiser, lance de novo.' };
  }

  // Por isso manda também a edição, com o que está na janela agora.
  // Se for igual ao gravado, o servidor não muda nada. Se for diferente, corrige.
  try {
    return { comanda: await api('PUT', `/comandas/${comandaId}/itens/${linhaId}`, escolhas), problema: null };
  } catch (erro) {
    if (erro.semResposta) throw erro; // a internet caiu de novo: repetir continua sendo seguro
    const problema = `O item já tinha entrado como ${gravado.quantidade}x ${gravado.nome}, e a mudança não foi aceita. ${erro.message}`;
    return { comanda, problema };
  }
}
