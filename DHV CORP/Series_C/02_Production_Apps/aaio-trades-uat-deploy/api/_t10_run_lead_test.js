// T10 (surface: Trades, area: Forms) — exercises the real api/lead.js handler
// end-to-end against the live private dhv-leads GitHub repo to produce a dated
// receipt that a lead lands there. Run manually, not part of the deployed app.
const { execSync } = require('child_process');
const handler = require('./lead.js');

process.env.LEADS_GITHUB_TOKEN = execSync('gh auth token').toString().trim();

function fakeReq(body) {
  return {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'T10-GL-FORM-01-test' },
    body
  };
}
function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: '' };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.end = (s) => { res.body = s; };
  return res;
}

(async () => {
  const req = fakeReq({
    form: 'trades-early-access',
    trade: 'plumbing',
    page: '/plumbing.html',
    email: 'gl-form-01-t10-test@example.com',
    phone: '555-010-1000',
    company: 'T10 Test Co',
    volume: '1-5/mo',
    sms_consent: true,
    extra: 'GL-FORM-01 T10 automated verification',
    language: 'en',
    ts: new Date().toISOString()
  });
  const res = fakeRes();
  await handler(req, res);
  console.log('STATUS=' + res.statusCode);
  console.log('BODY=' + res.body);
  if (res.statusCode !== 200) process.exit(1);
  const parsed = JSON.parse(res.body);
  if (!parsed.ok || !parsed.id) process.exit(1);
  console.log('T10_PASS id=' + parsed.id);
})().catch((e) => { console.error('T10_FAIL', e); process.exit(1); });
