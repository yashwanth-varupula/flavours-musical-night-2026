import {
  connectDatabase,
  disconnectDatabase,
  ensureDatabaseInitialized,
} from '../config/db.js';
import { runNonDestructiveTicketingMigration } from '../services/migrationService.js';

async function main() {
  const conn = await connectDatabase();
  console.log(`Connected to ${conn.connection.db?.databaseName ?? 'flavours_musical_night'}`);
  await ensureDatabaseInitialized();
  const summary = await runNonDestructiveTicketingMigration();
  console.log('Non-destructive migration completed:', JSON.stringify(summary, null, 2));
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('Migration failed:', (err as Error).message);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
