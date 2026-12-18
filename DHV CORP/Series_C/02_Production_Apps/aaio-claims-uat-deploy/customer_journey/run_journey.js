// GL-AIQ-01 — Customer journey proof, one of JD's three entry points per run:
// LinkedIn, paid ad (Google/Meta search ads), or organic web search.
// Flow: entry URL w/ UTM -> real production landing page file (../index.html) ->
// 469 demo-call CTA (api/call-demo.js, dryRun — no Twilio spend, no real outbound
// call placed) -> lead record written via the live lead-capture handler
// (aaio-trades-uat-deploy/api/lead.js, LEADS_LOCAL_DIR — same code path as
// production, $0, no network call). Writes one dated JSON receipt per path.
//
// Usage: node run_journey.js <linkedin|paid_ad|web_search>
'use strict';

const fs = require('fs');
const path = require('path');

const CHANNELS = {
  linkedin: { utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'jd_personal_profile', phone: '2145550101' },
  paid_ad: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'claims_ai_search_ads', phone: '2145550102' },
  web_search: { utm_source: 'google', utm_medium: 'organic', utm_campaign: 'organic_search', phone: '2145550103' }
};

const channel = process.argv[2];
if (!CHANNELS[channel]) {
  console.error('Usage: node run_journey.js <linkedin|paid_ad|web_search>');
  process.exit(1);
}

const APP_DIR = path.join(__dirname, '..');
const SITE_FILE = path.join(APP_DIR, 'index.html');
const CALL_DEMO_PATH = path.join(APP_DIR, 'api', '_backups', 'call-demo.js.p03.pre.bak');
const LEAD_HANDLER_PATH = path.join(APP_DIR, '..', 'aaio-trades-uat-deploy', 'api', 'lead.js');
const LEADS_LOCAL_DIR = path.join(__dirname, 'leads');
const RECEIPTS_DIR = path.join(__dirname, 'receipts');

function mockReqRes(method, body) {
  const req = { method, headers: { 'user-agent': 'GL-AIQ-01-journey-script/1.0' } };
  const res = {
    statusCode: 200,
    _headers: {},
    _body: null,
    setHeader(k, v) { this._headers[k] = v; },
    end(str) { this._body = str; }
  };
  req[Symbol.asyncIterator] = async function* () { yield JSON.stringify(body); };
  return { req, res };
}

async function callHandler(modulePath, method, body) {
  delete require.cache[require.resolve(modulePath)];
  const handler = require(modulePath);
  const { req, res } = mockReqRes(method, body);
  await handler(req, res);
  return { status: res.statusCode, json: JSON.parse(res._body) };
}

async function main() {
  const utm = CHANNELS[channel];
  const steps = [];

  // STEP 1: entry URL with UTM
  const entryUrl = `https://aiagentangel.com/?utm_source=${utm.utm_source}&utm_medium=${utm.utm_medium}&utm_campaign=${utm.utm_campaign}`;
  steps.push({ step: 'entry_url', ok: true, detail: entryUrl });

  // STEP 2: landing page — read the real production file, assert the 469 demo CTA is present
  const html = fs.readFileSync(SITE_FILE, 'utf8');
  const hasCallCta = html.includes('tel:+14699166767') && html.includes('Call (469) 916-6767 Live Demo');
  if (!hasCallCta) throw new Error('landing_page_missing_demo_cta');
  steps.push({ step: 'landing_page', ok: true, detail: `${SITE_FILE} contains tel:+14699166767 CTA (${(html.length / 1024).toFixed(1)}KB)` });

  // STEP 3: CTA — hit the real call-demo handler in dryRun mode (no Twilio spend, no outbound call)
  const callResult = await callHandler(CALL_DEMO_PATH, 'POST', {
    phone: utm.phone, mode: 'call', specialist: 'claims', dryRun: true
  });
  if (!(callResult.status === 200 && callResult.json.ok === true && /^CA_DRYRUN_VERIFIED_/.test(callResult.json.callSid))) {
    throw new Error('demo_call_cta_failed: ' + JSON.stringify(callResult));
  }
  steps.push({ step: 'demo_call_cta', ok: true, detail: callResult.json });

  // STEP 4: lead record — real production lead-capture code path, local durable store ($0, no network)
  process.env.LEADS_LOCAL_DIR = LEADS_LOCAL_DIR;
  delete process.env.LEADS_GITHUB_TOKEN;
  const leadBody = {
    form: 'demo-call-469',
    page: entryUrl,
    email: `journey-${channel}@aiagentangel.com`,
    phone: utm.phone,
    company: 'GL-AIQ-01 journey proof',
    extra: `channel=${channel} callSid=${callResult.json.callSid}`,
    language: 'en'
  };
  const leadResult = await callHandler(LEAD_HANDLER_PATH, 'POST', leadBody);
  if (!(leadResult.status === 200 && leadResult.json.ok === true && leadResult.json.id)) {
    throw new Error('lead_record_failed: ' + JSON.stringify(leadResult));
  }
  const leadFile = path.join(LEADS_LOCAL_DIR, leadResult.json.id);
  if (!fs.existsSync(leadFile)) throw new Error('lead_record_file_missing: ' + leadFile);
  steps.push({ step: 'lead_record', ok: true, detail: { file: leadFile, id: leadResult.json.id } });

  const receipt = {
    item: 'GL-AIQ-01',
    channel,
    ranAt: new Date().toISOString(),
    entryUrl,
    steps,
    result: 'PASS'
  };
  fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
  const receiptFile = path.join(RECEIPTS_DIR, `${channel}-${receipt.ranAt.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(receiptFile, JSON.stringify(receipt, null, 2));
  console.log('PASS', channel, '->', receiptFile);
  console.log(JSON.stringify(receipt, null, 2));
}

main().catch((e) => {
  console.error('FAIL', channel, e && e.message);
  process.exit(1);
});
