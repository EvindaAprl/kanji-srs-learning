import { startServer } from './server-app.mjs';

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
