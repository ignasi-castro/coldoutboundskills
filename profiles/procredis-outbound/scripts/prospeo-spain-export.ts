import { writeFileSync } from 'fs';

const API_KEY = process.env.PROSPEO_API_KEY;
if (!API_KEY) {
  console.error('Set PROSPEO_API_KEY environment variable first.');
  process.exit(1);
}

const RATE_LIMIT_MS = 550;
const MAX_RETRIES = 5;

const FILTERS = {
  person_job_title: {
    include: [
      "Director Comercial", "Director de Ventas", "Jefe de Ventas",
      "Director General", "Gerente General", "CEO",
      "Sales Director", "Commercial Director", "Head of Sales",
      "Head of Business Development", "Director de Desarrollo de Negocio",
      "General Director", "Managing Director"
    ]
  },
  person_location_search: {
    include: ["Spain #ES"]
  },
  company_headcount_custom: {
    min: 20,
    max: 300
  },
  company_industry: {
    include: [
      "General Manufacturing", "Industrial Machinery Manufacturing",
      "Machinery Manufacturing", "Appliances, Electrical, and Electronics Manufacturing",
      "Plastics Manufacturing", "Plastics and Rubber Product Manufacturing",
      "Packaging and Containers", "Oil, Gas, and Mining",
      "Chemical Manufacturing", "Paper and Forest Products",
      "Textile Manufacturing", "Food and Beverage Manufacturing",
      "Automotive", "Motor Vehicle Manufacturing",
      "Aviation & Aerospace", "Aviation and Aerospace Component Manufacturing",
      "Defense and Space Manufacturing", "Shipbuilding",
      "Railroad Equipment Manufacturing", "Renewable Energy",
      "Glass, Ceramics and Concrete Manufacturing", "Building Materials",
      "Automation Machinery Manufacturing", "Mechanical or Industrial Engineering",
      "Fabricated Metal Products", "Metal Treatments",
      "Primary Metal Manufacturing",
      "Agriculture, Construction, Mining Machinery Manufacturing",
      "Construction Hardware Manufacturing", "Wood Product Manufacturing",
      "Paint, Coating, and Adhesive Manufacturing",
      "Metalworking Machinery Manufacturing",
      "Boilers, Tanks, and Shipping Container Manufacturing",
      "Transportation Equipment Manufacturing",
      "Engines and Power Transmission Equipment Manufacturing",
      "Turned Products and Fastener Manufacturing",
      "HVAC and Refrigeration Equipment Manufacturing",
      "Climate Technology Product Manufacturing",
      "Measuring and Control Instrument Manufacturing",
      "Semiconductor Manufacturing"
    ]
  },
  person_contact_details: {
    email: ["VERIFIED"]
  }
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function searchPage(page: number, retries = 0): Promise<any> {
  await sleep(RATE_LIMIT_MS);

  const res = await fetch('https://api.prospeo.io/search-person', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-KEY': API_KEY! },
    body: JSON.stringify({ page, filters: FILTERS }),
  });

  if (res.status === 429 && retries < MAX_RETRIES) {
    const backoff = Math.min(2000 * Math.pow(2, retries), 60000);
    console.log(`  Rate limited, waiting ${backoff / 1000}s...`);
    await sleep(backoff);
    return searchPage(page, retries + 1);
  }

  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  return res.json();
}

const seenLinkedIn = new Set<string>();
const seenEmail = new Set<string>();

function isDuplicate(person: any): boolean {
  const li = person.linkedin_url;
  const em = person.email;
  if (li && seenLinkedIn.has(li)) return true;
  if (em && seenEmail.has(em)) return true;
  if (li) seenLinkedIn.add(li);
  if (em) seenEmail.add(em);
  return false;
}

function escapeCSV(val: any): string {
  if (val == null) return '';
  const s = String(val);
  return s.includes(',') || s.includes('"') || s.includes('\n')
    ? `"${s.replace(/"/g, '""')}"` : s;
}

function resultToRow(r: any): string[] {
  const p = r.person || {};
  const c = r.company || {};
  return [
    p.first_name, p.last_name, p.full_name, p.current_job_title,
    p.email, p.email_status, p.phone, p.linkedin_url,
    p.location?.city, p.location?.state, p.location?.country,
    c.name, c.domain, c.linkedin_url, c.industry,
    c.headcount, c.headcount_range,
    (c.technologies || []).join('; '),
    c.location?.city, c.location?.state, c.location?.country,
  ];
}

const CSV_HEADERS = [
  'first_name', 'last_name', 'full_name', 'job_title',
  'email', 'email_status', 'phone', 'linkedin_url',
  'person_city', 'person_state', 'person_country',
  'company_name', 'company_domain', 'company_linkedin', 'company_industry',
  'company_headcount', 'company_headcount_range',
  'company_technologies',
  'company_city', 'company_state', 'company_country',
];

async function main() {
  console.log('Running initial search...');
  const first = await searchPage(1);

  if (first.error) {
    console.error('API error:', first.message || first.error_code);
    process.exit(1);
  }

  const totalCount = first.pagination?.total_count || 0;
  const totalPages = first.pagination?.total_page || 0;
  console.log(`Found ${totalCount.toLocaleString()} total results (${totalPages} pages)`);
  console.log(`Estimated credits: ~${totalPages}`);

  const rows: string[][] = [];

  for (const r of first.results || []) {
    if (!isDuplicate(r.person)) rows.push(resultToRow(r));
  }
  console.log(`  Page 1/${totalPages} — ${rows.length} contacts`);

  for (let page = 2; page <= totalPages; page++) {
    const data = await searchPage(page);
    for (const r of data.results || []) {
      if (!isDuplicate(r.person)) rows.push(resultToRow(r));
    }
    if (page % 10 === 0 || page === totalPages) {
      console.log(`  Page ${page}/${totalPages} — ${rows.length} contacts so far`);
    }
  }

  const outputFile = 'profiles/procredis-outbound/prospeo-spain-export.csv';
  const lines = [CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCSV).join(','));
  }
  writeFileSync(outputFile, lines.join('\n'), 'utf-8');
  console.log(`\nExport complete!`);
  console.log(`  File: ${outputFile}`);
  console.log(`  Contacts: ${rows.length.toLocaleString()}`);
}

main().catch(e => { console.error(e); process.exit(1); });
