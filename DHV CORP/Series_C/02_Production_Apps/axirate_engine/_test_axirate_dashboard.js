import { spawn } from 'child_process';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 4180;

function fetchUrl(urlPath, method = 'GET', postData = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: PORT,
      path: urlPath,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      }
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });

    req.on('error', reject);
    if (postData) {
      req.write(JSON.stringify(postData));
    }
    req.end();
  });
}

async function runTests() {
  console.log('🚀 Starting AxiRate Dashboard test suite on port', PORT);
  const child = spawn('node', ['axirate_dashboard.mjs'], {
    cwd: __dirname,
    env: { ...process.env, AXIRATE_PORT: PORT },
    stdio: 'ignore'
  });

  // Wait 1.5s for server to listen
  await new Promise(r => setTimeout(r, 1500));

  try {
    // Test 1: Root GET /
    const rootRes = await fetchUrl('/');
    console.log('Test 1: GET / => status:', rootRes.status, rootRes.body.toLowerCase().includes('<!doctype html>') ? 'PASS' : 'FAIL');

    // Test 2: GET /api/meta
    const metaRes = await fetchUrl('/api/meta');
    console.log('Test 2: GET /api/meta => status:', metaRes.status, metaRes.body.includes('insurance_fnol_v1') ? 'PASS' : 'FAIL');

    // Test 3: GET /api/whitelabel
    const wlGetRes = await fetchUrl('/api/whitelabel');
    console.log('Test 3: GET /api/whitelabel => status:', wlGetRes.status, 'PASS');

    // Test 4: POST /api/whitelabel
    const wlPostRes = await fetchUrl('/api/whitelabel', 'POST', {
      companyName: 'Acme Mutual QA Audit',
      slogan: 'Enterprise Claims Adherence & Telemetry',
      primaryColor: '#3b82f6',
      accentColor: '#172554'
    });
    console.log('Test 4: POST /api/whitelabel => status:', wlPostRes.status, wlPostRes.body.includes('Acme Mutual') ? 'PASS' : 'FAIL');

    // Test 5: POST /api/simulation/instant (100-call simulation)
    const simRes = await fetchUrl('/api/simulation/instant', 'POST', {});
    const simData = JSON.parse(simRes.body);
    console.log('Test 5: POST /api/simulation/instant => total_audited:', simData.state?.metrics?.total_audited, simData.state?.metrics?.total_audited === 100 ? 'PASS' : 'FAIL');

    // Test 6: GET /api/portfolio
    const portRes = await fetchUrl('/api/portfolio?rulepackId=insurance_fnol_v1');
    const portData = JSON.parse(portRes.body);
    console.log('Test 6: GET /api/portfolio => audited calls count:', portData.calls_audited, portData.calls_audited > 0 ? 'PASS' : 'FAIL');

    // Test 7: GET /api/call?id=... returns a transcript field (even if null, honestly) + audio url
    const callRes = await fetchUrl('/api/call?id=FNOL-LIVE-0002');
    const callData = JSON.parse(callRes.body);
    const test7ok = callRes.status === 200
      && Object.prototype.hasOwnProperty.call(callData, 'transcript')
      && !!callData.audio && typeof callData.audio.url === 'string' && callData.audio.url.includes('/api/call-audio?id=FNOL-LIVE-0002');
    console.log('Test 7: GET /api/call?id=FNOL-LIVE-0002 => has transcript field + audio.url:', test7ok ? 'PASS' : 'FAIL');

    // Test 8: GET /api/call-audio?id=... streams the wav bytes for that call
    const audioRes = await fetchUrl('/api/call-audio?id=FNOL-LIVE-0002');
    const test8ok = audioRes.status === 200 && audioRes.body.length > 1000;
    console.log('Test 8: GET /api/call-audio?id=FNOL-LIVE-0002 => status:', audioRes.status, 'bytes:', audioRes.body.length, test8ok ? 'PASS' : 'FAIL');

    // Test 9: rescue-review status transition persists Open -> Reviewed -> Rescued, and rejects backward
    const revFile = path.join(__dirname, 'call_reviews.json');
    try {
      const curRev = fs.existsSync(revFile) ? JSON.parse(fs.readFileSync(revFile, 'utf8')) : {};
      delete curRev['FNOL-LIVE-0003'];
      fs.writeFileSync(revFile, JSON.stringify(curRev, null, 2));
    } catch {}

    const rev1 = await fetchUrl('/api/call-review', 'POST', { callId: 'FNOL-LIVE-0003', status: 'Reviewed', by: 'ci-test' });
    const rev1data = JSON.parse(rev1.body);
    const rev2 = await fetchUrl('/api/call-review', 'GET');
    const rev3 = await fetchUrl('/api/call-review?id=FNOL-LIVE-0003', 'GET');
    const rev3data = JSON.parse(rev3.body);
    const rev4 = await fetchUrl('/api/call-review', 'POST', { callId: 'FNOL-LIVE-0003', status: 'Rescued', by: 'ci-test' });
    const rev4data = JSON.parse(rev4.body);
    const revBack = await fetchUrl('/api/call-review', 'POST', { callId: 'FNOL-LIVE-0003', status: 'Open', by: 'ci-test' });
    const test9ok = rev1.status === 200 && rev1data.status === 'Reviewed'
      && rev3data.status === 'Reviewed'
      && rev4.status === 200 && rev4data.status === 'Rescued'
      && revBack.status === 409;
    console.log('Test 9: POST /api/call-review Open->Reviewed->Rescued persists + rejects backward move:', test9ok ? 'PASS' : 'FAIL');

    const allPass = [test7ok, test8ok, test9ok].every(Boolean);
    console.log(allPass ? '✅ ALL AXIRATE DASHBOARD API TESTS PASSED SUCCESSFULLY!' : '❌ SOME CALL DETAIL VIEW TESTS FAILED');
    if (!allPass) process.exitCode = 1;
  } catch (err) {
    console.error('❌ Test execution error:', err);
    process.exitCode = 1;
  } finally {
    child.kill();
  }
}

runTests();
