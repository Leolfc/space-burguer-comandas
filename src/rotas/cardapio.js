import { Router } from 'express';
import { lerCardapio } from '../servicos/cardapio.js';

export const rotasDoCardapio = Router();

rotasDoCardapio.get('/cardapio', async (req, res) => {
  res.json(await lerCardapio());
});
