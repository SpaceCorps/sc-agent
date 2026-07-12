import { startSlackBot, stopSlackBot } from './slack';
import { startDiscordBot, stopDiscordBot } from './discord';
import { sessionManager } from './session-manager';
import * as dotenv from 'dotenv';

dotenv.config();

async function main() {
  console.log('======================================');
  console.log('Starting SpaceCorps sc-agent Daemon...');
  console.log('======================================');
  
  await startSlackBot();
  await startDiscordBot();
  
  console.log('Daemon is active and listening for events.');
}

// Clean shutdown handlers
async function shutdown(signal: string) {
  console.log(`Received ${signal}. Shutting down sc-agent daemon cleanly...`);
  
  try {
    await stopSlackBot();
    await stopDiscordBot();
    sessionManager.killSession('Daemon shutdown.');
  } catch (err) {
    console.error(`Error during daemon cleanup: ${err}`);
  }
  
  console.log('Shutdown completed.');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main().catch((err) => {
  console.error('Fatal error starting sc-agent daemon:', err);
  process.exit(1);
});
