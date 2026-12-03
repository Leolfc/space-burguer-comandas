// Erro que vira resposta para a tela, com o status HTTP certo.
// Uso: throw new ErroHttp(409, 'MESA_OCUPADA', 'Esta mesa já tem uma comanda aberta.', { comandaId });
// O último é opcional: dados que a tela precisa para reagir ao erro.
export class ErroHttp extends Error {
  constructor(status, codigo, mensagem, dados = {}) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.dados = dados;
  }
}

// Último passo do Express: todo erro de qualquer rota termina aqui.
// Os quatro parâmetros são obrigatórios, é por eles que o Express sabe que isto trata erros.
export function responderErro(erro, req, res, next) {
  if (res.headersSent) return next(erro);

  if (erro instanceof ErroHttp) {
    return res.status(erro.status).json({ erro: erro.message, codigo: erro.codigo, ...erro.dados });
  }

  // JSON quebrado ou grande demais: quem errou foi o pedido, não o servidor.
  if (erro.status >= 400 && erro.status < 500) {
    return res.status(erro.status).json({ erro: 'Pedido inválido.', codigo: 'PEDIDO_INVALIDO' });
  }

  // Erro inesperado: o detalhe fica no log do servidor, e a tela recebe só um aviso.
  console.error(erro);
  res.status(500).json({ erro: 'Algo deu errado no servidor. Tente de novo.', codigo: 'ERRO_INTERNO' });
}
