// Como dinheiro, horários e opções aparecem escritos.

// Sempre Brasília, mesmo que o aparelho esteja com outro fuso.
const FUSO = 'America/Sao_Paulo';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

// 3200 vira "R$ 32,00". É o único lugar das telas que divide por 100.
export const emReais = (centavos) => moeda.format(centavos / 100);

// "19:12"
export const hora = (data) =>
  new Date(data).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });

// "02/12/2026 às 19:12"
export const diaEHora = (data) => `${new Date(data).toLocaleDateString('pt-BR', { timeZone: FUSO })} às ${hora(data)}`;

// "2026-12-02", o formato do <input type="date"> e da rota do histórico.
// A Suécia entra só porque escreve as datas exatamente assim.
export const diaDe = (data) => new Date(data).toLocaleDateString('sv-SE', { timeZone: FUSO });

// Há quanto tempo: "agora", "35 min", "1h05"
export function tempoDesde(data) {
  const minutos = Math.floor((Date.now() - new Date(data)) / 60_000);
  if (minutos < 1) return 'agora'; // vale também se o relógio do aparelho estiver atrasado
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`;
}

// plural(1, 'item', 'itens') vira "1 item"
export const plural = (numero, um, varios) => `${numero} ${numero === 1 ? um : varios}`;

export const nomeDaMesa = (mesa) => (mesa.nome ? `Mesa ${mesa.numero} · ${mesa.nome}` : `Mesa ${mesa.numero}`);

export const PONTOS_DA_CARNE = { MAL_PASSADO: 'Mal passado', AO_PONTO: 'Ao ponto', BEM_PASSADO: 'Bem passado' };

export const FORMAS_DE_PAGAMENTO = {
  DINHEIRO: 'Dinheiro',
  PIX: 'PIX',
  CARTAO_DEBITO: 'Cartão de débito',
  CARTAO_CREDITO: 'Cartão de crédito',
};
