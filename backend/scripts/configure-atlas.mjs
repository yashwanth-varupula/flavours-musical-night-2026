import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const envPath = path.resolve(process.cwd(), '.env');

function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });

    const onData = (char) => {
      const s = String(char);
      if (s === '\r' || s === '\n' || s === '\u0004') {
        process.stdin.removeListener('data', onData);
      } else {
        process.stdout.clearLine?.(0);
        process.stdout.cursorTo?.(0);
        process.stdout.write(question + '*'.repeat(rl.line.length));
      }
    };

    process.stdin.on('data', onData);
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

function promptVisible(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  if (!fs.existsSync(envPath)) {
    console.error('backend/.env not found.');
    process.exit(1);
  }

  let content = fs.readFileSync(envPath, 'utf8');

  const dbPassword = (await promptHidden('Enter MongoDB Atlas DB user password (hidden): ')).trim();
  if (dbPassword) {
    const encodedPassword = encodeURIComponent(dbPassword);
    const uri = `mongodb+srv://yashwanthAI:${encodedPassword}@cluster0.zit2q1j.mongodb.net/flavours_musical_night?retryWrites=true&w=majority`;
    content = content.replace(/^MONGODB_URI=.*$/m, `MONGODB_URI=${uri}`);
  }

  const adminEmail = (await promptVisible('Enter Super Admin email (leave blank to skip): ')).trim();
  if (adminEmail) {
    const adminPassword = (await promptHidden('Enter Super Admin password (min 8 chars, hidden): ')).trim();
    if (adminPassword.length < 8) {
      console.error('Admin password must be at least 8 characters.');
      process.exit(1);
    }
    content = content.replace(/^SEED_ADMIN_EMAIL=.*$/m, `SEED_ADMIN_EMAIL=${adminEmail}`);
    content = content.replace(/^SEED_ADMIN_PASSWORD=.*$/m, `SEED_ADMIN_PASSWORD=${adminPassword}`);
  }

  fs.writeFileSync(envPath, content, 'utf8');
  console.log('backend/.env updated securely (credentials not displayed).');
}

main().catch((err) => {
  console.error('Configuration error:', err.message);
  process.exit(1);
});
