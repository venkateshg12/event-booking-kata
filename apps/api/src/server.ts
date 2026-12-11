import { createApp } from './app.js';
import { PORT } from './constants/env.js';

// Entry point: the only file that starts listening. Everything else
// lives in createApp() so tests never need a running server.
const port = Number(PORT ?? 4000);

createApp().listen(port, (error) => {
  // Express 5 passes startup errors (such as the port being in use) here.
  if (error) throw error;
  console.log(`API listening on http://localhost:${PORT}`);
});
