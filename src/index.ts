import { Application } from '@/app';

const app = new Application();

app.start().catch((err) => {
  console.error('Fatal: Failed to start Unosend', err);
  process.exit(1);
});

const shutdown = () => {
  void app.stop().then(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (reason) => console.error('Unhandled rejection', reason));
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception', err);
  shutdown();
});
