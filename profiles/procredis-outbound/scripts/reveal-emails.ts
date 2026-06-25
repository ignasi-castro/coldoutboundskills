import { readFileSync, writeFileSync } from 'fs';

const API_KEY = process.env.PROSPEO_API_KEY;
if (!API_KEY) { console.error('Set PROSPEO_API_KEY'); process.exit(1); }

const RATE_LIMIT_MS = 500;
const MAX_RETRIES = 3;
const INPUT_FILE = 'profiles/procredis-outbound/prospeo-spain-final.csv';
const OUTPUT_FILE = 'profiles/procredis-outbound/prospeo-spain-with-emails.csv';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current); current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function escapeCSV(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n'))
    return `"${val.replace(/"/g, '""')}"`;
  return val;
}

async function findEmail(firstName: string, lastName: string, domain: string, retries = 0): Promise<{ email: string; status: string }> {
  await sleep(RATE_LIMIT_MS);

  if (!firstName || !lastName || !domain) return { email: '', status: 'MISSING_DATA' };

  try {
    const res = await fetch('https://api.prospeo.io/enrich-person', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-KEY': API_KEY! },
      body: JSON.stringify({
        only_verified_email: true,
        data: {
          first_name: firstName,
          last_name: lastName,
          company_website: domain,
        },
      }),
    });

    if (res.status === 429 && retries < MAX_RETRIES) {
      const backoff = Math.min(2000 * Math.pow(2, retries), 30000);
      console.log(`  Rate limited, waiting ${backoff / 1000}s...`);
      await sleep(backoff);
      return findEmail(firstName, lastName, domain, retries + 1);
    }

    if (!res.ok) return { email: '', status: `ERROR_${res.status}` };

    const data = await res.json();
    if (data.error) return { email: '', status: data.error_code || 'NO_MATCH' };

    const person = data.person || {};
    const emailObj = person.email;
    let email = '';
    let status = '';

    if (typeof emailObj === 'string') {
      email = emailObj;
      status = 'FOUND';
    } else if (emailObj && typeof emailObj === 'object') {
      email = emailObj.email || '';
      status = emailObj.status || 'FOUND';
    }

    if (email && email.includes('@') && !email.includes('*')) {
      return { email, status };
    }
    return { email: '', status: 'NOT_FOUND' };
  } catch (e: any) {
    return { email: '', status: `ERROR: ${e.message?.slice(0, 50)}` };
  }
}

async function main() {
  const csv = readFileSync(INPUT_FILE, 'utf-8');
  const lines = csv.split('\n').filter(l => l.trim());
  const headers = parseCSVLine(lines[0]);

  const emailIdx = headers.indexOf('email');
  const emailStatusIdx = headers.indexOf('email_status');
  const firstNameIdx = headers.indexOf('first_name');
  const lastNameIdx = headers.indexOf('last_name');
  const domainIdx = headers.indexOf('company_domain');

  console.log(`Loaded ${lines.length - 1} contacts`);

  let found = 0;
  let notFound = 0;
  let errors = 0;
  const outputLines: string[] = [lines[0]]; // Keep header

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const firstName = cols[firstNameIdx] || '';
    const lastName = cols[lastNameIdx] || '';
    const domain = cols[domainIdx] || '';

    const result = await findEmail(firstName, lastName, domain);

    if (result.email) {
      cols[emailIdx] = result.email;
      cols[emailStatusIdx] = result.status;
      found++;
    } else {
      cols[emailIdx] = '';
      cols[emailStatusIdx] = result.status;
      if (result.status.startsWith('ERROR')) errors++;
      else notFound++;
    }

    outputLines.push(cols.map(escapeCSV).join(','));

    if (i % 100 === 0 || i === lines.length - 1) {
      console.log(`  ${i}/${lines.length - 1} — found: ${found}, not found: ${notFound}, errors: ${errors}`);
    }
  }

  writeFileSync(OUTPUT_FILE, outputLines.join('\n'), 'utf-8');
  console.log(`\nDone!`);
  console.log(`  File: ${OUTPUT_FILE}`);
  console.log(`  Emails found: ${found}`);
  console.log(`  Not found: ${notFound}`);
  console.log(`  Errors: ${errors}`);
  console.log(`  Credits used: ~${found}`);
}

main().catch(e => { console.error(e); process.exit(1); });
