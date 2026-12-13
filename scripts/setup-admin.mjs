import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEY_LEN = 32;
const PBKDF2_DIGEST = 'sha256';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--') && i + 1 < argv.length) {
      const key = token.slice(2);
      args[key] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function hashPasswordNode(password, saltHex) {
  const saltBytes = Buffer.from(saltHex, 'hex');
  return crypto
    .pbkdf2Sync(password, saltBytes, PBKDF2_ITERATIONS, PBKDF2_KEY_LEN, PBKDF2_DIGEST)
    .toString('hex');
}

function upsertEnvVars(filePath, updates) {
  let content = '';
  if (fs.existsSync(filePath)) {
    content = fs.readFileSync(filePath, 'utf8');
  }
  const lines = content ? content.split(/\r?\n/) : [];
  const remaining = new Map(Object.entries(updates));
  const nextLines = lines.map((line) => {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (match && remaining.has(match[1])) {
      const key = match[1];
      const val = remaining.get(key);
      remaining.delete(key);
      return `${key}=${val}`;
    }
    return line;
  });

  for (const [key, val] of remaining.entries()) {
    nextLines.push(`${key}=${val}`);
  }

  const finalOutput = `${nextLines.filter((l, idx, arr) => idx < arr.length - 1 || l !== '').join('\n')}\n`;
  fs.writeFileSync(filePath, finalOutput, 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let email = args.email ? String(args.email).trim().toLowerCase() : '';
  let name = args.name ? String(args.name).trim() : '';
  let password = args.password ? String(args.password) : '';

  if (!email || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!email) {
        email = (await rl.question('Admin Email (e.g. admin@vistara.edu.in): '))
          .trim()
          .toLowerCase();
      }
      if (!name) {
        const enteredName = (
          await rl.question('Admin Display Name [Vistara Administrator]: ')
        ).trim();
        name = enteredName || 'Vistara Administrator';
      }
      if (!password) {
        password = await rl.question('Admin Password (min 8 characters): ');
      }
    } finally {
      rl.close();
    }
  } else if (!name) {
    name = 'Vistara Administrator';
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Error: Invalid email address.');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('Error: Admin password must be at least 8 characters long.');
    process.exit(1);
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasswordNode(password, saltHex);

  const envLocalPath = path.resolve(process.cwd(), '.env.local');
  upsertEnvVars(envLocalPath, {
    VITE_DEV_ADMIN_EMAIL: email,
    VITE_DEV_ADMIN_NAME: name,
    VITE_DEV_ADMIN_SALT: saltHex,
    VITE_DEV_ADMIN_HASH: hashHex,
  });

  console.log('\nDevelopment admin account configured in .env.local (salted PBKDF2-SHA256 hash only).');
  console.log(`- Email: ${email}`);
  console.log(`- Name:  ${name}`);
  console.log('Restart your Vite dev server (`npm run dev`) so import.meta.env picks up the new values.');
}

main().catch((err) => {
  console.error('Failed to configure admin account:', err.message);
  process.exit(1);
});
