import { start } from '../src/server.mjs';

const port = Number(process.argv[2] ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Choose a port from 1 to 65535, e.g. npm run dev -- 3100');
}

// Pass only local settings so exported deployment credentials and database paths stay out of the demo.
const club = `http://localhost:${port}`;
const media = `http://127.0.0.1:${port}`;
try {
  await start({ PORT: String(port), TV_CLUB_PUBLIC_URL: club });
  console.log(`TV Club           ${club}/\nMedia Discussions ${media}/\nGuides            ${media}/docs`);
} catch (error) {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${port} is busy. Stop the other server or choose another port with npm run dev -- <port>.`);
  process.exitCode = 1;
}
