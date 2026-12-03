// Só recebe e responde. As regras estão em servicos/comandas.js.
// Toda rota que muda a comanda devolve a comanda inteira, e a tela não precisa buscar de novo.
import { Router } from 'express';
import {
  abrirComanda,
  cancelarComanda,
  editarItem,
  enviarParaCozinha,
  fecharComanda,
  lancarItem,
  lerComanda,
  lerHistorico,
  removerItem,
} from '../servicos/comandas.js';

export const rotasDasComandas = Router();

rotasDasComandas.post('/comandas', async (req, res) => {
  res.status(201).json(await abrirComanda(req.body?.mesaId, req.usuario));
});

// O histórico: /comandas?dia=2026-12-02
rotasDasComandas.get('/comandas', async (req, res) => {
  res.json(await lerHistorico(req.query.dia));
});

rotasDasComandas.get('/comandas/:id', async (req, res) => {
  res.json(await lerComanda(req.params.id));
});

rotasDasComandas.post('/comandas/:id/itens', async (req, res) => {
  res.status(201).json(await lancarItem(req.params.id, req.body, req.usuario));
});

rotasDasComandas.put('/comandas/:id/itens/:linhaId', async (req, res) => {
  res.json(await editarItem(req.params.id, req.params.linhaId, req.body));
});

rotasDasComandas.delete('/comandas/:id/itens/:linhaId', async (req, res) => {
  res.json(await removerItem(req.params.id, req.params.linhaId, req.usuario));
});

rotasDasComandas.post('/comandas/:id/enviar-cozinha', async (req, res) => {
  res.json(await enviarParaCozinha(req.params.id, req.usuario));
});

rotasDasComandas.post('/comandas/:id/fechar', async (req, res) => {
  res.json(await fecharComanda(req.params.id, req.body, req.usuario));
});

rotasDasComandas.post('/comandas/:id/cancelar', async (req, res) => {
  res.json(await cancelarComanda(req.params.id, req.usuario));
});
