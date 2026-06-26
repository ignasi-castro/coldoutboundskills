import { readFileSync } from 'fs';

const API_KEY = process.env.SMARTLEAD_API_KEY;
if (!API_KEY) { console.error('Set SMARTLEAD_API_KEY'); process.exit(1); }

const BASE = 'https://server.smartlead.ai/api/v1';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// --- Args ---
const args = process.argv.slice(2);
const leadsFile = args.find(a => a.startsWith('--leads='))?.split('=')[1];
const variantsFile = args.find(a => a.startsWith('--variants='))?.split('=')[1];
const inboxFile = args.find(a => a.startsWith('--inboxes='))?.split('=')[1];
if (!leadsFile || !variantsFile || !inboxFile) {
  console.error('Usage: --leads=file.csv --variants=file.yaml --inboxes=ids.json');
  process.exit(1);
}

// --- Simple YAML parser (enough for our schema) ---
function parseYaml(text: string): any {
  const result: any = {};
  const lines = text.split('\n');
  let currentKey = '';
  let currentList: any[] = [];
  let inBody = false;
  let bodyKey = '';
  let bodyContent = '';
  let sequences: any[] = [];
  let currentStep: any = null;
  let currentVariant: any = null;

  // For this specific schema, just extract what we need with regex
  result.name = text.match(/^name:\s*"?([^"\n]+)"?/m)?.[1] || 'Campaign';

  // Extract sequences manually
  const stepBlocks = text.split(/^\s+-\s+step:/m).slice(1);
  result.sequences = stepBlocks.map(block => {
    const step = parseInt(block.match(/^\s*(\d+)/)?.[1] || '1');
    const delay = parseInt(block.match(/delay_days:\s*(\d+)/)?.[1] || '0');
    const subject = block.match(/subject:\s*"([^"]*)"/)?.[1] || '';
    const bodyMatch = block.match(/body:\s*\|\n([\s\S]*?)(?=\n\s+-\s+(?:step|label)|$)/);
    let body = '';
    if (bodyMatch) {
      body = bodyMatch[1].split('\n').map(l => l.replace(/^\s{10}/, '')).join('\n').trim();
    }
    return { step, delay_days: delay, subject, body };
  });

  // Schedule
  result.schedule = {
    timezone: text.match(/timezone:\s*(.+)/)?.[1]?.trim() || 'Europe/Madrid',
    days: JSON.parse(text.match(/days:\s*(\[[\d,\s]+\])/)?.[1] || '[1,2,3,4,5]'),
    start_hour: text.match(/start_hour:\s*"?(\d+:\d+)"?/)?.[1] || '08:00',
    end_hour: text.match(/end_hour:\s*"?(\d+:\d+)"?/)?.[1] || '17:00',
  };

  return result;
}

// --- CSV parser ---
function parseCSV(text: string): Record<string, string>[] {
  const lines = text.split('\n').filter(l => l.trim());
  const headers = parseCSVLine(lines[0]);
  return lines.slice(1).map(line => {
    const cols = parseCSVLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => row[h] = cols[i] || '');
    return row;
  });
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

// --- API helpers ---
async function api(method: string, path: string, body?: any): Promise<any> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${BASE}${path}${sep}api_key=${API_KEY}`;
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json();
}

// --- Main ---
async function main() {
  // Load files
  const variants = parseYaml(readFileSync(variantsFile!, 'utf-8'));
  const leads = parseCSV(readFileSync(leadsFile!, 'utf-8'));
  const inboxIds: number[] = JSON.parse(readFileSync(inboxFile!, 'utf-8'));

  console.log(`Campaign: ${variants.name}`);
  console.log(`Leads: ${leads.length}`);
  console.log(`Steps: ${variants.sequences.length}`);
  console.log(`Inboxes: ${inboxIds.length}`);

  // 1. Create campaign
  const campaign = await api('POST', '/campaigns/create', { name: variants.name });
  const campaignId = campaign.id;
  console.log(`\n✓ Campaign created: #${campaignId}`);

  // 2. Save sequences
  const seqPayload = {
    sequences: variants.sequences.map((s: any) => ({
      seq_number: s.step,
      seq_delay_details: { delay_in_days: s.delay_days },
      seq_variants: [
        { variant_label: 'A', subject: s.subject, email_body: `<div>${s.body.replace(/\n/g, '<br>')}</div>` }
      ]
    }))
  };

  await api('POST', `/campaigns/${campaignId}/sequences`, seqPayload);
  console.log(`✓ Sequence saved (${variants.sequences.length} steps)`);

  // 3. Attach inboxes
  await api('POST', `/campaigns/${campaignId}/email-accounts`, { email_account_ids: inboxIds });
  console.log(`✓ ${inboxIds.length} inboxes attached`);

  // 4. Upload leads in batches
  const BATCH_SIZE = 100;
  let uploaded = 0;
  const customFields = [
    'ai_specific_product', 'ai_product_category', 'ai_sales_team_size',
    'ai_weekly_coverage', 'ai_company_count', 'ai_months_to_cover',
    'ai_competitor_name', 'ai_competitor_new_hires', 'ai_region'
  ];

  // Filter leads: must have valid email
  const validLeads = leads.filter(l => l.email && l.email.includes('@') && !l.email.includes('*'));
  console.log(`Valid leads with email: ${validLeads.length} / ${leads.length}`);

  for (let i = 0; i < validLeads.length; i += BATCH_SIZE) {
    const batch = validLeads.slice(i, i + BATCH_SIZE);
    const leadList = batch.map(lead => {
      const obj: any = {
        email: lead.email.trim(),
        first_name: (lead.first_name || '').trim(),
        last_name: (lead.last_name || '').trim(),
        company_name: (lead.company_name || '').replace(/[®™©]/g, '').trim(),
      };
      // Add custom fields — clean values
      const cf: Record<string, string> = {};
      for (const field of customFields) {
        const val = (lead[field] || '').trim();
        if (val) cf[field] = val;
      }
      if (lead.linkedin_url) cf.linkedin_url = lead.linkedin_url.trim();
      if (lead.job_title) cf.job_title = lead.job_title.trim();
      if (lead.company_domain) cf.company_domain = lead.company_domain.trim();
      obj.custom_fields = cf;
      return obj;
    });

    try {
      await api('POST', `/campaigns/${campaignId}/leads`, { lead_list: leadList });
      uploaded += batch.length;
    } catch (e: any) {
      console.log(`  Warning: batch ${i / BATCH_SIZE + 1} error: ${e.message?.slice(0, 100)}`);
    }
    await sleep(500);
  }
  console.log(`✓ ${uploaded} leads uploaded (${Math.ceil(validLeads.length / BATCH_SIZE)} batches)`);

  // 5. Settings
  try {
    await api('POST', `/campaigns/${campaignId}/settings`, {
      track_settings: ['DONT_TRACK_EMAIL_OPEN', 'DONT_TRACK_LINK_CLICK'],
      stop_lead_settings: 'STOP_LEAD_ON_REPLY',
    });
    console.log(`✓ Settings applied (no tracking, stop on reply)`);
  } catch (e) {
    console.log(`  Warning: settings may need manual config`);
  }

  // 6. Schedule
  try {
    await api('POST', `/campaigns/${campaignId}/schedule`, {
      timezone: variants.schedule.timezone,
      days_of_the_week: variants.schedule.days,
      start_hour: variants.schedule.start_hour,
      end_hour: variants.schedule.end_hour,
    });
    console.log(`✓ Schedule set (${variants.schedule.days.join(',')} ${variants.schedule.start_hour}-${variants.schedule.end_hour} ${variants.schedule.timezone})`);
  } catch (e) {
    console.log(`  Warning: schedule may need manual config`);
  }

  console.log(`\n========================================`);
  console.log(`Campaign is in DRAFT. Review + Start:`);
  console.log(`→ https://app.smartlead.ai/app/email-campaign/${campaignId}`);
  console.log(`========================================`);
}

main().catch(e => { console.error(e); process.exit(1); });
