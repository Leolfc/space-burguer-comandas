// Toda conversa das telas com o servidor passa por aqui.
// Uso: const { usuario } = await api('GET', '/eu');
// Se algo der errado, lança um ErroDaApi com a mensagem pronta para mostrar na tela.

const TELA_DE_LOGIN = '/login.html';

// No 4G ruim, um pedido pode ficar pendurado por minutos, com o botão travado.
const PRAZO = 15_000; // em milissegundos

export class ErroDaApi extends Error {
  // "dados" é a resposta inteira. Alguns erros trazem algo a mais, como o comandaId de MESA_OCUPADA.
  constructor(mensagem, codigo, dados = {}) {
    super(mensagem);
    this.codigo = codigo;
    this.dados = dados;
  }

  // Não chegou resposta, então não dá para saber se o servidor gravou ou não.
  get semResposta() {
    return this.codigo === 'SEM_CONEXAO' || this.codigo === 'SEM_RESPOSTA';
  }
}

export async function api(metodo, caminho, corpo) {
  const pedido = { method: metodo, signal: AbortSignal.timeout(PRAZO) };
  if (corpo !== undefined) {
    pedido.headers = { 'Content-Type': 'application/json' };
    pedido.body = JSON.stringify(corpo);
  }

  let resposta;
  try {
    resposta = await fetch(`/api${caminho}`, pedido);
  } catch {
    throw new ErroDaApi('Sem conexão com o servidor. Confira a internet e tente de novo.', 'SEM_CONEXAO');
  }

  if (resposta.status === 204) return null; // deu certo e não há nada para devolver

  // Enquanto o servidor reinicia, quem responde é o proxy, com uma página que não é JSON.
  const dados = await resposta.json().catch(() => null);
  if (resposta.ok && dados) return dados;

  // O login venceu ou a pessoa foi desativada: volta para a tela de entrada.
  if (resposta.status === 401 && location.pathname !== TELA_DE_LOGIN) {
    location.replace(TELA_DE_LOGIN);
  }

  throw new ErroDaApi(
    dados?.erro ?? 'O servidor não respondeu direito. Tente de novo em instantes.',
    dados?.codigo ?? 'SEM_RESPOSTA',
    dados ?? {},
  );
}
