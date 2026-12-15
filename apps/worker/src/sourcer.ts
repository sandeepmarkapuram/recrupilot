import { chromium, type Browser, type Page } from 'playwright';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Multi-site candidate sourcing.
 *
 * Pipeline: scrape public sources with Playwright -> normalise with Groq (or a heuristic fallback)
 * -> upsert into Supabase `candidates` on `profile_url`.
 *
 * Sources:
 *  - GitHub user search (works logged out; name, handle, bio, location).
 *  - X-ray web search for `site:linkedin.com/in` and `site:stackoverflow.com/users`, tried on
 *    DuckDuckGo HTML first, then Bing. Results are kept only when the URL really is a profile
 *    page, so an engine that ignores `site:` yields nothing rather than junk.
 * No login walls are touched and no bot-detection workarounds are used: a blocked source reports an
 * error in `SourcingResult.sources` and the run continues with the others.
 */

export type SourcePortal = 'GitHub' | 'LinkedIn' | 'Stack Overflow';

export interface SourcingRequest {
  role: string;
  skills: string[];
  location?: string;
  count: number;
}

export interface RawProfile {
  source_portal: SourcePortal;
  profile_url: string;
  name?: string;
  handle?: string;
  headline: string;
  snippet: string;
  location?: string;
  inferred_skills: string[];
}

export interface NormalizedCandidate {
  full_name: string;
  current_title: string;
  experience_years: number | null;
  location: string | null;
  skills: string[];
  parsed_summary: string;
  source_portal: SourcePortal;
  profile_url: string;
}

export interface SourceReport {
  found: number;
  engine?: string;
  error?: string;
}

export interface SourcingResult {
  request: SourcingRequest;
  raw_count: number;
  enrichment: 'groq' | 'heuristic';
  candidates: NormalizedCandidate[];
  saved: number;
  save_error?: string;
  sources: Record<'github' | 'linkedin_xray' | 'stackoverflow_xray', SourceReport>;
}

export interface SourcingOptions {
  supabase: SupabaseClient | null;
  groqApiKey?: string;
  /** Max results kept per source before enrichment. Defaults to max(count, 5), capped at 20. */
  perSourceLimit?: number;
  headless?: boolean;
}

const NAV_TIMEOUT = 20_000;
const GROQ_MODEL = 'llama-3.3-70b-versatile';

/** Skills recognised in bios and snippets, in addition to whatever the request asked for. */
const KNOWN_SKILLS = [
  'Playwright', 'Cypress', 'Selenium', 'WebdriverIO', 'Appium', 'Jest', 'Mocha', 'Pytest', 'TestNG', 'JUnit',
  'Cucumber', 'BDD', 'Postman', 'REST Assured', 'API Testing', 'Performance Testing', 'JMeter', 'k6',
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Go', 'Golang', 'Rust', 'C#', '.NET', 'C++', 'Ruby', 'PHP', 'Scala', 'Swift',
  'React', 'Angular', 'Vue', 'Next.js', 'Node.js', 'Express', 'Django', 'Flask', 'FastAPI', 'Spring', 'Spring Boot',
  'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'Jenkins', 'GitHub Actions', 'GitLab', 'CI/CD',
  'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Kafka', 'Spark', 'Airflow', 'dbt', 'Snowflake',
  'Machine Learning', 'PyTorch', 'TensorFlow', 'LLM', 'Android', 'iOS', 'Flutter', 'React Native',
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function inferSkills(text: string, requested: string[] = []): string[] {
  const found = new Map<string, string>();
  for (const skill of [...requested, ...KNOWN_SKILLS]) {
    const key = skill.toLowerCase();
    if (found.has(key)) continue;
    // Word-ish boundaries that still work for skills like "C#", ".NET" and "CI/CD".
    if (new RegExp(`(^|[^a-z0-9])${escapeRe(key)}($|[^a-z0-9])`, 'i').test(text)) found.set(key, skill);
  }
  return [...found.values()];
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

async function scrapeGitHub(page: Page, req: SourcingRequest, limit: number): Promise<RawProfile[]> {
  const loc = req.location ? ` location:"${req.location}"` : '';
  // Bios rarely contain full role titles, so search by skill first and fall back to the role's last word.
  const queries = [...req.skills.slice(0, 2), req.role.split(/\s+/).pop() ?? req.role]
    .filter((q, i, a) => q && a.indexOf(q) === i)
    .map((q) => `${q}${loc}`);

  const byUrl = new Map<string, RawProfile>();
  for (const q of queries) {
    if (byUrl.size >= limit) break;
    await page.goto(`https://github.com/search?type=users&q=${encodeURIComponent(q)}`, {
      waitUntil: 'domcontentloaded',
      timeout: NAV_TIMEOUT,
    });
    const list = page.locator('[data-testid="results-list"]');
    try {
      await list.waitFor({ timeout: 10_000 });
    } catch {
      continue; // no results for this query
    }
    const items = await list.evaluate((root) =>
      [...root.children].map((item) => {
        const links = [...item.querySelectorAll<HTMLAnchorElement>('h3 a')];
        const href = links[0]?.getAttribute('href') ?? '';
        const firstLi = item.querySelector('ul li');
        const locationText = firstLi && !firstLi.querySelector('[aria-label]') ? firstLi.textContent : null;
        return {
          href,
          name: links.length > 1 ? links[0].textContent : null,
          handle: (links.length > 1 ? links[1] : links[0])?.textContent ?? null,
          bio: item.querySelector('[data-component="Text"]')?.textContent ?? null,
          location: locationText,
        };
      }),
    );
    for (const it of items) {
      if (!/^\/[A-Za-z0-9-]+$/.test(it.href)) continue;
      const url = `https://github.com${it.href}`;
      if (byUrl.has(url)) continue;
      const bio = clean(it.bio);
      byUrl.set(url, {
        source_portal: 'GitHub',
        profile_url: url,
        name: clean(it.name) || undefined,
        handle: clean(it.handle) || it.href.slice(1),
        headline: bio,
        snippet: bio,
        location: clean(it.location) || undefined,
        inferred_skills: inferSkills(bio, req.skills),
      });
      if (byUrl.size >= limit) break;
    }
  }
  return [...byUrl.values()];
}

// ---------------------------------------------------------------------------
// X-ray search (DuckDuckGo HTML, then Bing)
// ---------------------------------------------------------------------------

interface SerpHit {
  url: string;
  title: string;
  snippet: string;
}

const PROFILE_PATTERNS: Record<'LinkedIn' | 'Stack Overflow', RegExp> = {
  LinkedIn: /^https?:\/\/([a-z]{2,3}\.)?(www\.)?linkedin\.com\/in\/[^/?#]+/i,
  'Stack Overflow': /^https?:\/\/(www\.)?stackoverflow\.com\/users\/\d+/i,
};

function buildXrayQuery(site: string, req: SourcingRequest): string {
  const parts = [`site:${site}`, `"${req.role}"`, ...req.skills.map((s) => `"${s}"`)];
  if (req.location) parts.push(`"${req.location}"`);
  return parts.join(' ');
}

async function searchDuckDuckGo(page: Page, query: string): Promise<SerpHit[]> {
  const res = await page.goto(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    waitUntil: 'domcontentloaded',
    timeout: NAV_TIMEOUT,
  });
  if (!res || res.status() >= 400) throw new Error(`DuckDuckGo HTTP ${res?.status() ?? 'no response'}`);
  return page.$$eval('.result', (nodes) =>
    nodes.map((n) => {
      const a = n.querySelector<HTMLAnchorElement>('a.result__a');
      let url = a?.href ?? '';
      // DDG wraps links as //duckduckgo.com/l/?uddg=<encoded target>
      try {
        const target = new URL(url, location.href).searchParams.get('uddg');
        if (target) url = target;
      } catch {
        /* keep raw */
      }
      return { url, title: a?.textContent ?? '', snippet: n.querySelector('.result__snippet')?.textContent ?? '' };
    }),
  );
}

async function searchBing(page: Page, query: string): Promise<SerpHit[]> {
  const res = await page.goto(`https://www.bing.com/search?setlang=en&q=${encodeURIComponent(query)}`, {
    waitUntil: 'domcontentloaded',
    timeout: NAV_TIMEOUT,
  });
  if (!res || res.status() >= 400) throw new Error(`Bing HTTP ${res?.status() ?? 'no response'}`);
  const hits = await page.$$eval('#b_results li.b_algo', (nodes) =>
    nodes.map((li) => ({
      url: li.querySelector<HTMLAnchorElement>('h2 a')?.href ?? '',
      title: li.querySelector('h2')?.textContent ?? '',
      snippet: li.querySelector('.b_caption p, p')?.textContent ?? '',
    })),
  );
  // Bing wraps links as /ck/a?...&u=a1<base64url target>
  return hits.map((h) => {
    try {
      const u = new URL(h.url).searchParams.get('u');
      if (u?.startsWith('a1')) return { ...h, url: Buffer.from(u.slice(2), 'base64url').toString('utf8') };
    } catch {
      /* keep raw */
    }
    return h;
  });
}

async function scrapeXray(
  page: Page,
  portal: 'LinkedIn' | 'Stack Overflow',
  req: SourcingRequest,
  limit: number,
): Promise<{ profiles: RawProfile[]; engine: string; errors: string[] }> {
  const site = portal === 'LinkedIn' ? 'linkedin.com/in' : 'stackoverflow.com/users';
  const query = buildXrayQuery(site, req);
  const errors: string[] = [];

  for (const [engine, search] of [
    ['duckduckgo', searchDuckDuckGo],
    ['bing', searchBing],
  ] as const) {
    let hits: SerpHit[];
    try {
      hits = await search(page, query);
    } catch (e) {
      errors.push(`${engine}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const seen = new Set<string>();
    const profiles: RawProfile[] = [];
    for (const h of hits) {
      const match = PROFILE_PATTERNS[portal].exec(h.url);
      if (!match) continue;
      const url = match[0].replace(/^http:/, 'https:');
      if (seen.has(url)) continue;
      seen.add(url);
      const title = clean(h.title);
      const snippet = clean(h.snippet);
      profiles.push({
        source_portal: portal,
        profile_url: url,
        // LinkedIn titles look like "Name - Title - Company | LinkedIn"; SO like "User Name - Stack Overflow".
        name: clean(title.split(/\s[-–|]\s/)[0]) || undefined,
        headline: title,
        snippet,
        inferred_skills: inferSkills(`${title} ${snippet}`, req.skills),
      });
      if (profiles.length >= limit) break;
    }
    if (profiles.length > 0) return { profiles, engine, errors };
    errors.push(`${engine}: ${hits.length} results, none were ${portal} profile URLs`);
  }
  return { profiles: [], engine: 'none', errors };
}

// ---------------------------------------------------------------------------
// Enrichment
// ---------------------------------------------------------------------------

function heuristicNormalize(p: RawProfile, req: SourcingRequest): NormalizedCandidate {
  const yrs = /(\d{1,2})\+?\s*(?:years?|yrs?)/i.exec(`${p.headline} ${p.snippet}`);
  const titleFromHeadline = p.source_portal === 'LinkedIn' ? clean(p.headline.split(/\s[-–|]\s/)[1]) : '';
  return {
    full_name: p.name ?? p.handle ?? p.profile_url,
    current_title: titleFromHeadline || clean(p.headline.split('|')[0]).slice(0, 120) || req.role,
    experience_years: yrs ? Number(yrs[1]) : null,
    location: p.location ?? req.location ?? null,
    skills: p.inferred_skills,
    parsed_summary: (p.snippet || p.headline).slice(0, 400),
    source_portal: p.source_portal,
    profile_url: p.profile_url,
  };
}

async function groqNormalize(
  raw: RawProfile[],
  req: SourcingRequest,
  apiKey: string,
): Promise<NormalizedCandidate[]> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You normalise scraped public candidate profiles for a recruitment CRM. ' +
            'Return JSON {"candidates": [...]} with exactly one entry per input profile, same order, each: ' +
            '{"profile_url": string (copy unchanged), "full_name": string, "current_title": string, ' +
            '"experience_years": number | null, "location": string | null, "skills": string[], "parsed_summary": string}. ' +
            'Use only facts in the input. experience_years is null unless the text states or clearly implies it. ' +
            'If no real name is present use the handle. parsed_summary is 1-2 neutral sentences on fit for the search.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            search: req,
            profiles: raw.map((p) => ({
              profile_url: p.profile_url,
              source_portal: p.source_portal,
              name: p.name,
              handle: p.handle,
              headline: p.headline,
              snippet: p.snippet,
              location: p.location,
              inferred_skills: p.inferred_skills,
            })),
          }),
        },
      ],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Groq sourcer error ${res.status}:`, errBody);
    throw new Error(`Groq ${res.status}: ${errBody.slice(0, 200)}`);
  }
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  const parsed = JSON.parse(body.choices[0].message.content) as { candidates?: Partial<NormalizedCandidate>[] };

  // Trust the model only for fields it can improve; url and portal always come from the scrape.
  const byUrl = new Map((parsed.candidates ?? []).map((c) => [c.profile_url, c]));
  return raw.map((p) => {
    const base = heuristicNormalize(p, req);
    const ai = byUrl.get(p.profile_url);
    if (!ai) return base;
    const years = typeof ai.experience_years === 'number' && ai.experience_years >= 0 && ai.experience_years < 60
      ? Math.round(ai.experience_years)
      : null;
    return {
      ...base,
      full_name: clean(ai.full_name) || base.full_name,
      current_title: clean(ai.current_title) || base.current_title,
      experience_years: years ?? base.experience_years,
      location: clean(ai.location) || base.location,
      skills: Array.isArray(ai.skills) && ai.skills.length
        ? [...new Set(ai.skills.map((s) => clean(String(s))).filter(Boolean))].slice(0, 15)
        : base.skills,
      parsed_summary: clean(ai.parsed_summary) || base.parsed_summary,
    };
  });
}

/** Ranks candidates by how many requested skills they match, then by whether a location matched. */
function rank(cands: NormalizedCandidate[], req: SourcingRequest): NormalizedCandidate[] {
  const want = req.skills.map((s) => s.toLowerCase());
  const loc = req.location?.toLowerCase();
  const score = (c: NormalizedCandidate) =>
    c.skills.filter((s) => want.includes(s.toLowerCase())).length * 10 +
    (loc && c.location?.toLowerCase().includes(loc) ? 3 : 0);
  return [...cands].sort((a, b) => score(b) - score(a));
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function runPlaywrightSourcing(
  input: SourcingRequest,
  opts: SourcingOptions,
): Promise<SourcingResult> {
  const req: SourcingRequest = {
    role: clean(input.role) || 'Software Engineer',
    skills: [...new Set(input.skills.map(clean).filter(Boolean))],
    location: clean(input.location) || undefined,
    count: Math.min(Math.max(1, Math.floor(input.count) || 5), 50),
  };
  const limit = Math.min(opts.perSourceLimit ?? Math.max(req.count, 5), 20);
  const sources: SourcingResult['sources'] = {
    github: { found: 0 },
    linkedin_xray: { found: 0 },
    stackoverflow_xray: { found: 0 },
  };
  const raw: RawProfile[] = [];

  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({ headless: opts.headless ?? true });
    const context = await browser.newContext({ locale: 'en-US' });

    // Each source gets its own page and runs in parallel; one failing source never sinks the run.
    const tasks: Promise<void>[] = [
      (async () => {
        const page = await context.newPage();
        try {
          const found = await scrapeGitHub(page, req, limit);
          raw.push(...found);
          sources.github = { found: found.length };
        } catch (e) {
          sources.github = { found: 0, error: e instanceof Error ? e.message : String(e) };
        } finally {
          await page.close();
        }
      })(),
      ...(['LinkedIn', 'Stack Overflow'] as const).map(async (portal) => {
        const key = portal === 'LinkedIn' ? 'linkedin_xray' : 'stackoverflow_xray';
        const page = await context.newPage();
        try {
          const { profiles, engine, errors } = await scrapeXray(page, portal, req, limit);
          raw.push(...profiles);
          sources[key] = { found: profiles.length, engine, ...(errors.length ? { error: errors.join('; ') } : {}) };
        } catch (e) {
          sources[key] = { found: 0, error: e instanceof Error ? e.message : String(e) };
        } finally {
          await page.close();
        }
      }),
    ];
    await Promise.all(tasks);
  } finally {
    await browser?.close();
  }

  let enrichment: SourcingResult['enrichment'] = 'heuristic';
  let normalized: NormalizedCandidate[] = [];
  if (raw.length) {
    if (opts.groqApiKey) {
      try {
        normalized = await groqNormalize(raw, req, opts.groqApiKey);
        enrichment = 'groq';
      } catch (e) {
        console.warn('[sourcer] Groq enrichment failed, using heuristics:', e);
      }
    }
    if (enrichment === 'heuristic') normalized = raw.map((p) => heuristicNormalize(p, req));
  }
  const candidates = rank(normalized, req).slice(0, req.count);

  let saved = 0;
  let save_error: string | undefined;
  if (opts.supabase && candidates.length) {
    const rows = candidates.map((c) => ({
      full_name: c.full_name,
      title: c.current_title,
      portal: c.source_portal,
      skills: c.skills,
      experience_years: c.experience_years,
      location: c.location,
      parsed_summary: c.parsed_summary,
      profile_url: c.profile_url,
    }));
    const { data, error } = await opts.supabase
      .from('candidates')
      .upsert(rows, { onConflict: 'profile_url' })
      .select('id');
    if (error) save_error = error.message;
    else saved = data?.length ?? 0;
  }

  return { request: req, raw_count: raw.length, enrichment, candidates, saved, save_error, sources };
}
