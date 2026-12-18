// api/enterprise-intake.js — Serverless Enterprise Edition & Pricing Request handler for AIAgentAngel.com
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'joshuadshipman/dhv-leads';

function cleanStr(val, maxLen = 256) {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanVolume(val) {
  return cleanStr(val, 64);
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
  }

  let body = req.body;
  if (body == null) {
    let raw = '';
    try {
      for await (const chunk of req) raw += chunk;
      body = JSON.parse(raw);
    } catch (_e) {
      body = null;
    }
  } else if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_e) {
      body = null;
    }
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
  }

  const companyName = cleanStr(body.companyName || (body.company && body.company.name) || '', 200);
  const contactName = cleanStr(body.contactName || (body.contact && body.contact.name) || '', 160);
  const workEmail = cleanStr(body.workEmail || (body.contact && body.contact.workEmail) || body.email || '', 320);
  const phone = cleanStr(body.phone || (body.contact && body.contact.phone) || '', 64);
  const goal = cleanStr(body.goal || (body.needs && body.needs.goal) || '', 1000);

  const missing = [];
  if (!companyName) missing.push('companyName');
  if (!contactName) missing.push('contactName');
  if (!workEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail)) missing.push('workEmail');
  if (!phone) missing.push('phone');
  if (!goal) missing.push('goal');

  if (missing.length > 0) {
    res.statusCode = 400;
    return res.end(JSON.stringify({
      ok: false,
      error: 'missing_or_invalid_required_fields',
      missing
    }));
  }

  const id = `ent-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const record = {
    id,
    ts: new Date().toISOString(),
    route: 'enterprise_sales_queue',
    jdLoopRequired: true,
    company: {
      name: companyName,
      website: cleanStr(body.companyWebsite || (body.company && body.company.website) || '', 256),
      type: cleanStr(body.companyType || (body.company && body.company.type) || '', 128),
      statesServed: cleanStr(body.statesServed || (body.company && body.company.statesServed) || '', 256)
    },
    contact: {
      name: contactName,
      title: cleanStr(body.contactTitle || (body.contact && body.contact.title) || '', 128),
      workEmail,
      phone,
      bestTime: cleanStr(body.bestTime || (body.contact && body.contact.bestTime) || '', 128)
    },
    staffing: {
      phoneAgents: cleanStr(body.phoneAgents || (body.staffing && body.staffing.phoneAgents) || '', 64),
      adjustersDispatchers: cleanStr(body.adjustersDispatchers || (body.staffing && body.staffing.adjustersDispatchers) || '', 64),
      officeStaff: cleanStr(body.officeStaff || (body.staffing && body.staffing.officeStaff) || '', 64),
      locations: cleanStr(body.locations || (body.staffing && body.staffing.locations) || '', 64),
      shifts: cleanStr(body.shifts || (body.staffing && body.staffing.shifts) || '', 128)
    },
    callVolume: {
      before9am: cleanVolume(body.volBefore9am || (body.callVolume && body.callVolume.before9am)),
      win9to12: cleanVolume(body.vol9to12 || (body.callVolume && body.callVolume.win9to12)),
      win12to3: cleanVolume(body.vol12to3 || (body.callVolume && body.callVolume.win12to3)),
      win3to6: cleanVolume(body.vol3to6 || (body.callVolume && body.callVolume.win3to6)),
      after6pm: cleanVolume(body.volAfter6pm || (body.callVolume && body.callVolume.after6pm)),
      overnight: cleanVolume(body.volOvernight || (body.callVolume && body.callVolume.overnight)),
      weekendPerDay: cleanVolume(body.volWeekendDay || (body.callVolume && body.callVolume.weekendPerDay)),
      peakStormSurge: cleanVolume(body.volPeakStorm || (body.callVolume && body.callVolume.peakStormSurge))
    },
    needs: {
      goal,
      languages: cleanStr(body.languages || (body.needs && body.needs.languages) || 'EN/ES', 128),
      phoneSystem: cleanStr(body.phoneSystem || (body.needs && body.needs.phoneSystem) || '', 160),
      claimsCrmSystem: cleanStr(body.claimsCrmSystem || (body.needs && body.needs.claimsCrmSystem) || '', 160)
    },
    integrationCompliance: {
      integrationType: cleanStr(body.integrationType || (body.integrationCompliance && body.integrationCompliance.integrationType) || '', 160),
      recordingConsentStates: cleanStr(body.recordingConsentStates || (body.integrationCompliance && body.integrationCompliance.recordingConsentStates) || '', 256),
      dataRetention: cleanStr(body.dataRetention || (body.integrationCompliance && body.integrationCompliance.dataRetention) || '', 160),
      securityQuestionnaire: cleanStr(body.securityQuestionnaire || (body.integrationCompliance && body.integrationCompliance.securityQuestionnaire) || 'No', 32)
    },
    timing: {
      targetGoLive: cleanStr(body.targetGoLive || (body.timing && body.timing.targetGoLive) || '', 128),
      decisionMakers: cleanStr(body.decisionMakers || (body.timing && body.timing.decisionMakers) || '', 256),
      budgetRange: cleanStr(body.budgetRange || (body.timing && body.timing.budgetRange) || '', 128)
    },
    ip: cleanStr((req.headers && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0] : ''), 64),
    ua: cleanStr(req.headers && req.headers['user-agent'], 256)
  };

  const localDir = process.env.LEADS_LOCAL_DIR;
  if (localDir) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
      fs.writeFileSync(path.join(localDir, `${id}.json`), JSON.stringify(record, null, 2));
    } catch (e) {
      console.log('[ENTERPRISE-INTAKE-LOCAL-WARN]', e && e.message);
    }
  }

  const token = process.env.LEADS_GITHUB_TOKEN;
  if (token) {
    try {
      await fetch(`https://api.github.com/repos/${REPO}/contents/leads/enterprise/${id}.json`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/vnd.github+json',
          'User-Agent': 'aiagentangel-com-enterprise-intake',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `enterprise-intake: ${companyName} (${workEmail})`,
          content: Buffer.from(JSON.stringify(record, null, 2), 'utf8').toString('base64')
        })
      });
    } catch (e) {
      console.log('[ENTERPRISE-INTAKE-GH-WARN]', e && e.message);
    }
  }

  console.log('[ENTERPRISE-INTAKE]', JSON.stringify({ id, companyName, workEmail, route: 'enterprise_sales_queue', jdLoopRequired: true }));
  res.statusCode = 200;
  return res.end(JSON.stringify({
    ok: true,
    id,
    route: 'enterprise_sales_queue',
    jdLoopRequired: true,
    message: `Enterprise intake ${id} queued for executive review and custom Phase 1 scoping.`
  }));
};
