# Campaign Plan — Procredis (Outbound)
Generated: 2026-06-25

## Business
Procredis builds outbound systems that generate commercial opportunities without needing to hire more sales people.
Website: https://www.procredis.com

## ICP
- **Titles:** Head of Sales, Sales Director, Commercial Director, Head of Business Development, CEO, General Director (+ all synonyms in FR/DE/ES/IT/PT/NL/ZH)
- **Industries:** All B2B manufacturing & industrial (construction materials, glass, ceramics, machinery, chemicals, plastics, automotive, etc.)
- **Headcount:** 20-300 employees
- **Geography:** Europe (FR, DE, ES, IT, PT, NL, BE, GB, CH, AT, SE, DK, NO, FI, PL, CZ, IE), US, China
- **Hard filters:** Job title, industry (B2B manufacturing only), headcount range, geography
- **Excluded domains:** saint-gobain.com, weber.com, riderglass.com

## Offer & Lead Magnet
- **Primary CTA:** "Want me to send the list?"
- **Free hook:** Market Map — a list of 200+ companies in their region/industry they're not reaching
- **Delivery:** Pull via Prospeo, send as reply attachment or link. No call needed.

## Top 3 Recommended Campaigns

1. **Market Map Offer** — Broad volume campaign. Lead with the free list of companies they could be selling to. Strong offer that delivers value before any conversation. Easiest to scale.

2. **New Sales Leader** — Focused on execs who started their role < 90 days ago. New leaders need quick wins and are open to new approaches. High conversion rate, small warm list.

3. **Lookalike — Construction Materials** — Target companies similar to Weber Saint-Gobain. Direct reference: "We helped a company just like yours generate €7M in pipeline." Tightest fit, strongest social proof.

Full strategy (21 campaigns): profiles/procredis-outbound/campaign-strategy.md

## Infrastructure Readiness
- [x] SMARTLEAD_API_KEY in .env
- [x] PROSPEO_API_KEY in .env
- [ ] MILLIONVERIFIER_API_KEY in .env — **missing, add before sending**
- [x] Domains purchased
- [x] Inboxes warmed 2+ weeks

## Next Steps

Your infra is ready. Time to build your list. Based on your ICP (sales/commercial leadership at B2B manufacturers, 20-300 employees, across Europe/US/China), the best fit is:

- **[A] /prospeo-full-export** → title-first search (best for: Sales Directors, Commercial Directors at manufacturing companies across geographies)
- **[B] /disco-like** → lookalike discovery (best for: "more companies like Weber Saint-Gobain and RiderGlass")
- **[C] /google-maps-list-builder** → local SMBs (best for: small manufacturers in specific cities/regions)
- **[D] /blitz-list-builder** → domain-first (best for: named-account ABM, specific company list)
- **[E] /competitor-engagers** → LinkedIn engagement (best for: people already engaging with sales/outbound content)

**Recommendation: Start with [A] /prospeo-full-export** — it matches your ICP directly (title + industry + headcount + geography) and produces the highest volume list. Use [B] /disco-like as a second pass to find companies similar to Weber and RiderGlass.
