import { networkInterfaces } from 'node:os';
import { demarrerServeur } from './serveur';

const { port } = await demarrerServeur({ port: Number(process.env.PORT) || 8080 });
console.log(`Club Manager en ligne : http://localhost:${port}`);
for (const i of Object.values(networkInterfaces()).flat()) {
  if (i && i.family === 'IPv4' && !i.internal) console.log(`  même Wi-Fi : http://${i.address}:${port}`);
}
