// Cadastra as mesas 1 a 15. Pode rodar quantas vezes quiser: só cria as que faltam,
// sem mexer no nome nem no "ativa" das que já existem.
import { conectar, prisma } from '../src/prisma.js';

const TOTAL_DE_MESAS = 15;

await conectar();

const existentes = await prisma.mesa.findMany();
const numerosExistentes = existentes.map((mesa) => mesa.numero);

const novas = [];
for (let numero = 1; numero <= TOTAL_DE_MESAS; numero++) {
  if (!numerosExistentes.includes(numero)) novas.push({ numero });
}
if (novas.length > 0) await prisma.mesa.createMany({ data: novas });

console.log(`Mesas criadas agora: ${novas.length}. Total no banco: ${await prisma.mesa.count()}.`);
await prisma.$disconnect();
