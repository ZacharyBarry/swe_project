import 'dotenv/config';
import { app } from './app.js';
import { hostedApp } from './hosted.js';

const port = Number(process.env.PORT ?? 3001);
const server = process.env.HOSTED_WORKSPACE === 'true' ? hostedApp : app;
server.listen(port, '127.0.0.1', () => {
  console.log(`Punch List API: http://127.0.0.1:${port}`);
});
