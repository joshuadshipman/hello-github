const express = require('express');
const { exec } = require('child_process');
const app = express();

const port = process.env.PORT || 8080;

const SCRIPTS = [
  'node sms_responder_daemon.js',
  'node youtube_monitor_daemon.js',
  'node thirty_min_reporter_daemon.js',
  'node refresh_ceo_dashboard.js',
  'python3 gmail_inbox_archiving_agent.py',
];

// Pass 4 hardening: adversarial/multi-turn callers hammer /trigger with rapid repeated
// POSTs (retries, interrupted-speech-style double submits, noisy-channel resends). Without
// a run guard, each burst spawns a fresh set of child processes on top of ones still running,
// so overlapping runs compound rather than coalesce. A single in-flight guard turns a burst of
// N adversarial retries into exactly one dispatch plus N "already running" acks, same as a
// catch-all should treat a mid-sentence digit correction as one journey, not N.
let triggerInFlight = false;

const EXEC_TIMEOUT_MS = 2 * 60 * 1000;

function dispatchScripts(scripts, execFn, onScriptDone) {
  let remaining = scripts.length;
  const results = [];
  if (remaining === 0 && typeof onScriptDone === 'function') onScriptDone(results);
  scripts.forEach((cmd) => {
    execFn(cmd, { timeout: EXEC_TIMEOUT_MS }, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error executing ${cmd}:`, error.message);
      } else {
        if (stdout) console.log(`[${cmd}] stdout:`, stdout);
        if (stderr) console.error(`[${cmd}] stderr:`, stderr);
      }
      results.push({ cmd, ok: !error, error: error ? error.message : null });
      remaining -= 1;
      if (remaining === 0 && typeof onScriptDone === 'function') onScriptDone(results);
    });
  });
}

/**
 * handleTrigger — pure-ish request handler, exported so it can be unit tested without
 * binding a port. Returns the {status, body} it sent so callers/tests can assert on it.
 */
function handleTrigger(req, res, execFn = exec) {
  if (triggerInFlight) {
    console.log('Trigger already in-flight; coalescing repeat/adversarial request.');
    res.status(429).send('Tasks already dispatched; previous run still in flight');
    return { status: 429, body: 'Tasks already dispatched; previous run still in flight' };
  }

  triggerInFlight = true;
  console.log('Received trigger from Cloud Scheduler. Executing consolidated background tasks...');

  dispatchScripts(SCRIPTS, execFn, () => {
    triggerInFlight = false;
  });

  res.status(200).send('Tasks dispatched');
  return { status: 200, body: 'Tasks dispatched' };
}

function resetTriggerStateForTest() {
  triggerInFlight = false;
}

app.post('/trigger', (req, res) => {
  try {
    handleTrigger(req, res);
  } catch (e) {
    triggerInFlight = false;
    console.error('Unhandled error in /trigger:', e.message);
    res.status(500).send('Internal error dispatching tasks');
  }
});

// Health check endpoint
app.get('/', (req, res) => {
  res.status(200).send('DHV Background Worker is healthy.');
});

if (require.main === module) {
  app.listen(port, () => {
    console.log(`DHV Background Worker listening on port ${port}`);
  });
}

module.exports = {
  app,
  SCRIPTS,
  handleTrigger,
  dispatchScripts,
  resetTriggerStateForTest,
};
