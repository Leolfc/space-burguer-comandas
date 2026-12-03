// Só recebe e responde. As regras estão em servicos/mesas.js.
import { Router } from 'express';
import { alterarMesa, criarMesa, listarMesas } from '../servicos/mesas.js';

export const rotasDasMesas = Router();

rotasDasMesas.get('/mesas', async (req, res) => {
  res.json(await listarMesas());
});

rotasDasMesas.post('/mesas', async (req, res) => {
  res.status(201).json(await criarMesa(req.body));
});

rotasDasMesas.patch('/mesas/:id', async (req, res) => {
  res.json(await alterarMesa(req.params.id, req.body));
});
