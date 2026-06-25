import { writeFileSync, readFileSync } from 'fs';

const API_KEY = process.env.PROSPEO_API_KEY;
if (!API_KEY) {
  console.error('Set PROSPEO_API_KEY environment variable first.');
  process.exit(1);
}

const RATE_LIMIT_MS = 550;
const MAX_RETRIES = 3;

// Broader sales titles to count full sales team
const SALES_TITLES = [
  "Sales", "Ventas", "Comercial", "Commercial",
  "Business Development", "Desarrollo de Negocio",
  "Account Manager", "Account Executive",
  "Key Account", "Sales Manager", "Sales Representative",
  "Delegado Comercial", "Técnico Comercial",
  "Sales Engineer", "Ingeniero Comercial",
  "Export Manager", "Director Comercial", "Director de Ventas",
  "Jefe de Ventas", "Head of Sales", "Sales Director",
  "BDR", "SDR", "Country Manager"
];

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function countSalesTeam(domain: string, retries = 0): Promise<number> {
  await sleep(RATE_LIMIT_MS);

  try {
    const res = await fetch('https://api.prospeo.io/search-person', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-KEY': API_KEY! },
      body: JSON.stringify({
        page: 1,
        filters: {
          company_domain: { include: [domain] },
          person_job_title: { include: SALES_TITLES },
        },
      }),
    });

    if (res.status === 429 && retries < MAX_RETRIES) {
      const backoff = Math.min(2000 * Math.pow(2, retries), 30000);
      console.log(`  Rate limited on ${domain}, waiting ${backoff / 1000}s...`);
      await sleep(backoff);
      return countSalesTeam(domain, retries + 1);
    }

    if (!res.ok) {
      console.log(`  Error ${res.status} for ${domain}`);
      return -1;
    }

    const data = await res.json();
    if (data.error) return -1;

    return data.pagination?.total_count || 0;
  } catch (e: any) {
    return -1;
  }
}

// Get unique domains from enriched CSV
function getUniqueDomains(): string[] {
  const csv = readFileSync('profiles/procredis-outbound/prospeo-spain-enriched.csv', 'utf-8');
  const lines = csv.split('\n');
  const headers = lines[0].split(',');
  const domainIdx = headers.indexOf('company_domain');

  const seen = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const domain = cols[domainIdx]?.trim();
    if (domain && !seen.has(domain)) seen.add(domain);
  }
  return Array.from(seen);
}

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

async function main() {
  const domains = getUniqueDomains();
  console.log(`Found ${domains.length} unique domains to check`);

  const results: Record<string, number> = {};
  let creditsUsed = 0;
  let successCount = 0;
  let errorCount = 0;

  for (let i = 0; i < domains.length; i++) {
    const domain = domains[i];
    const count = await countSalesTeam(domain);

    if (count >= 0) {
      results[domain] = count;
      if (count > 0) creditsUsed++;
      successCount++;
    } else {
      errorCount++;
    }

    if ((i + 1) % 100 === 0 || i === domains.length - 1) {
      console.log(`  ${i + 1}/${domains.length} checked (${successCount} ok, ${errorCount} errors, ~${creditsUsed} credits)`);
    }
  }

  const outputFile = 'profiles/procredis-outbound/sales-team-counts.json';
  writeFileSync(outputFile, JSON.stringify(results, null, 2), 'utf-8');

  // Stats
  const counts = Object.values(results).filter(c => c > 0);
  const avg = counts.length > 0 ? (counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1) : 0;

  console.log(`\nDone!`);
  console.log(`  File: ${outputFile}`);
  console.log(`  Total domains: ${domains.length}`);
  console.log(`  With sales team data: ${counts.length}`);
  console.log(`  Average sales team size: ${avg}`);
  console.log(`  Credits used: ~${creditsUsed}`);
}

main().catch(e => { console.error(e); process.exit(1); });
