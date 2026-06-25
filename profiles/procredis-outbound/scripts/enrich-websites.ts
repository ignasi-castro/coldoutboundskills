import { writeFileSync, readFileSync } from 'fs';

// --- Config ---
const CONCURRENCY = 10;
const TIMEOUT_MS = 8000;
const INPUT_FILE = 'profiles/procredis-outbound/prospeo-spain-qualified.csv';
const OUTPUT_FILE = 'profiles/procredis-outbound/website-scrapes.json';

// --- Extract unique domains ---
function getUniqueDomains(): { domain: string; name: string; industry: string }[] {
  const csv = readFileSync(INPUT_FILE, 'utf-8');
  const lines = csv.split('\n');
  const headers = lines[0].split(',');
  const domainIdx = headers.indexOf('company_domain');
  const nameIdx = headers.indexOf('company_name');
  const industryIdx = headers.indexOf('company_industry');

  const seen = new Set<string>();
  const companies: { domain: string; name: string; industry: string }[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const domain = cols[domainIdx]?.trim();
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    companies.push({
      domain,
      name: cols[nameIdx]?.trim() || '',
      industry: cols[industryIdx]?.trim() || '',
    });
  }
  return companies;
}

// Simple CSV line parser that handles quoted fields
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// --- Fetch and extract text ---
async function scrapeWebsite(domain: string): Promise<string> {
  const url = `https://${domain}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; research bot)',
        'Accept': 'text/html',
        'Accept-Language': 'es,en;q=0.9',
      },
      redirect: 'follow',
    });

    if (!res.ok) return `ERROR: ${res.status}`;

    const html = await res.text();
    // Strip HTML tags, extract text
    const text = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2000); // Keep first 2000 chars

    return text || 'EMPTY';
  } catch (e: any) {
    if (e.name === 'AbortError') return 'ERROR: timeout';
    return `ERROR: ${e.message?.slice(0, 100)}`;
  } finally {
    clearTimeout(timeout);
  }
}

// --- Batch processor ---
async function processBatch(
  companies: { domain: string; name: string; industry: string }[],
  batchStart: number
): Promise<Record<string, { name: string; industry: string; text: string }>> {
  const results: Record<string, { name: string; industry: string; text: string }> = {};

  const promises = companies.map(async (c) => {
    const text = await scrapeWebsite(c.domain);
    results[c.domain] = { name: c.name, industry: c.industry, text };
  });

  await Promise.all(promises);
  return results;
}

// --- Main ---
async function main() {
  const companies = getUniqueDomains();
  console.log(`Found ${companies.length} unique domains to scrape`);

  const allResults: Record<string, { name: string; industry: string; text: string }> = {};
  let successCount = 0;
  let errorCount = 0;

  for (let i = 0; i < companies.length; i += CONCURRENCY) {
    const batch = companies.slice(i, i + CONCURRENCY);
    const results = await processBatch(batch, i);

    for (const [domain, data] of Object.entries(results)) {
      allResults[domain] = data;
      if (data.text.startsWith('ERROR')) {
        errorCount++;
      } else {
        successCount++;
      }
    }

    const progress = Math.min(i + CONCURRENCY, companies.length);
    if (progress % 100 === 0 || progress === companies.length) {
      console.log(`  ${progress}/${companies.length} scraped (${successCount} ok, ${errorCount} errors)`);
    }
  }

  writeFileSync(OUTPUT_FILE, JSON.stringify(allResults, null, 2), 'utf-8');
  console.log(`\nScrape complete!`);
  console.log(`  File: ${OUTPUT_FILE}`);
  console.log(`  Total: ${companies.length}`);
  console.log(`  Success: ${successCount}`);
  console.log(`  Errors: ${errorCount}`);
}

main().catch(e => { console.error(e); process.exit(1); });
