import {
  connectDatabase,
  disconnectDatabase,
  ensureDatabaseInitialized,
} from '../config/db.js';
import {
  ensureDefaultEvent,
  reconcilePhysicalInventory,
  seedInitialSuperAdmin,
} from '../services/seedService.js';

async function runSeed() {
  const conn = await connectDatabase();
  const dbName = conn.connection.db?.databaseName ?? 'flavours_musical_night';
  console.log('MongoDB Connected Successfully.');
  console.log(`Database: ${dbName}`);
  console.log(`Connection Status: ${conn.connection.readyState === 1 ? 'ACTIVE' : 'INACTIVE'}`);

  const collections = await ensureDatabaseInitialized();
  console.log(`Collections & Indexes Verified (${collections.length}): ${collections.join(', ')}`);

  const event = await ensureDefaultEvent();
  console.log(
    `Event Verified: ${event.restaurantName} — ${event.eventTitle} (${event.eventDate}) | Price: INR ${event.ticketPriceInr}`
  );

  const inventory = await reconcilePhysicalInventory(
    event._id,
    event.ticketPriceInr,
    event.physicalTicketQuota
  );
  console.log(
    `Physical Inventory Reconciled: ${inventory.totalPhysical}/${event.physicalTicketQuota} total (${inventory.createdNow} created, ${inventory.available} AVAILABLE, ${inventory.sold} SOLD, ${inventory.damaged} DAMAGED, ${inventory.cancelled} CANCELLED, unique IDs=${inventory.uniqueTicketNumbers}, unique QRs=${inventory.uniqueQrTokens})`
  );

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || 'Flavours Owner';

  if (adminEmail && adminPassword) {
    const { user, staff, created } = await seedInitialSuperAdmin({
      email: adminEmail,
      password: adminPassword,
      fullName: adminName,
    });
    console.log(
      `Super Admin ${created ? 'Created' : 'Verified'}: ${user.email} (${staff.employeeCode})`
    );
  } else {
    console.log(
      'Super Admin seed skipped: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in backend/.env to create.'
    );
  }

  await disconnectDatabase();
}

runSeed().catch(async (err) => {
  console.error('Seed error:', (err as Error).message);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
