// T10 (surface: Trades, area: Forms) — GL-FORM-01 verification harness.
// Invokes the REAL production handler (api/lead.js) in-process with a mock
// req/res, exercising the actual GitHub-contents-API persistence path (not a
// reimplementation). Requires LEADS_GITHUB_TOKEN in env. $0 spend: GitHub REST
// API write to the user's own existing private repo, no paid services.
const handler = require('../api/lead.js');

function mockReqRes(payload) {
  const req = {
    method: 'POST',
    headers: { 'user-agent': 'GL-FORM-01-T10', 'x-forwarded-for': '203.0.113.7' },
    body: payload
  };
  let statusCode = 200;
  const headers = {};
  let ended = '';
  const res = {
    setHeader: (k, v) => { headers[k] = v; },
    get statusCode() { return statusCode; },
    set statusCode(v) { statusCode = v; },
    end: (s) => { ended = s; }
  };
  return { req, res, get: () => ({ statusCode, headers, body: ended }) };
}

(async () => {
  const { req, res, get } = mockReqRes({
    form: 'trades-early-access',
    trade: 'plumbing',
    page: '/plumbing.html',
    email: 'gl-form-01-t10-test@dhvcorp.test',
    phone: '555-010-0199',
    company: 'GL-FORM-01 T10 Verification',
    volume: '1-5/mo',
    sms_consent: true,
    extra: 'automated T10 go-live verification run',
    language: 'en',
    ts: new Date().toISOString()
  });

  await handler(req, res);
  const result = get();
  console.log('STATUS=' + result.statusCode);
  console.log('BODY=' + result.body);
})();
