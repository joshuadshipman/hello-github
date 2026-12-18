#!/usr/bin/env node
'use strict';

/**
 * DHV CORP — Automated Verification & Regression Suite:
 * Multi-Tenant Customer Portal Login, Subdomain Router & Collision-Free Identity
 * ==============================================================================
 * Verifies:
 *  1. Three "Joe's Plumbing" shops in Dallas, TX generate unique collision-free `tenant_id`s
 *     and resolve deterministically by owner 10-digit mobile number or dedicated DID.
 *  2. Franchise / Multi-Location owner (`+12145550999`) receives `SELECT_WORKSPACE` only AFTER
 *     cryptographic 6-digit OTP verification and can switch into either shop.
 *  3. Vanity Subdomains (`dhv.agentangel.io`, `gainsco.aiagentangel.com`, `lonestar.aiagentangel.com`,
 *     `apex.agentangel.io`) and Universal Portals (`portal.agentangel.io`, `portal.aiagentangel.com`)
 *     resolve accurately, while unrecognized subdomains (`randomguess.aiagentangel.com`) execute a
 *     silent HTTP 302 redirect to `portal.*` (zero tenant enumeration).
 *  4. Insurance Carrier Work-Email Home Realm Discovery (`adjuster@gainsco.com`) resolves to
 *     `claims_tx_gainsco` with 12-hour SOC 2 session TTL.
 *  5. NIST SP 800-63B 5-attempt cap locks brute-force OTP guessing on the 6th attempt.
 *  6. 1-Tap SMS Magic Link minting & verification succeeds and rejects tampered signatures.
 *  7. `login.html` contains ZERO `<select>` dropdowns (no public business name directory),
 *     includes `autocomplete="one-time-code"`, and enforces DHV brand tokens (`#172554`, `#3B82F6`, `#EEF0F4`).
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const {
  PortalLoginAndTenantAuthEngine,
  generateCollisionFreeTenantId,
  normalizePhoneE164,
  detectIdentifierType
} = require('./portal_login_and_tenant_auth_engine');

function runAllTests() {
  const results = [];
  const engine = new PortalLoginAndTenantAuthEngine();

  // TEST 1: Three "Joe's Plumbing" shops in Dallas, TX — Collision-Free Tenant IDs & Phone Login
  {
    const id1 = generateCollisionFreeTenantId({
      vertical: 'plumb',
      businessName: "Joe's Plumbing",
      state: 'TX',
      city: 'Dallas',
      phoneE164: '(214) 555-0144'
    });
    const id2 = generateCollisionFreeTenantId({
      vertical: 'plumb',
      businessName: "Joe's Plumbing",
      state: 'TX',
      city: 'Dallas',
      phoneE164: '(972) 555-0899'
    });
    const id3 = generateCollisionFreeTenantId({
      vertical: 'plumb',
      businessName: "Joe's Plumbing",
      state: 'TX',
      city: 'Dallas',
      phoneE164: '(469) 555-0312'
    });

    assert.strictEqual(id1, 'tenant_plumb_joes_plumbing_tx_dallas_0144');
    assert.strictEqual(id2, 'tenant_plumb_joes_plumbing_tx_dallas_0899');
    assert.strictEqual(id3, 'tenant_plumb_joes_plumbing_tx_dallas_0312');

    for (const [phone, expectedId] of [
      ['(214) 555-0144', id1],
      ['(972) 555-0899', id2],
      ['(469) 555-0312', id3]
    ]) {
      const challenge = engine.requestPortalLoginCode({
        identifier: phone,
        host: 'portal.agentangel.io'
      });
      assert.strictEqual(challenge.ok, true);
      const verified = engine.verifyPortalLoginCode({
        identifier: phone,
        code: challenge._testOtpCode,
        host: 'portal.agentangel.io'
      });
      assert.strictEqual(verified.ok, true);
      assert.strictEqual(verified.status, 'AUTHENTICATED');
      assert.strictEqual(verified.tenantId, expectedId);
    }
    results.push('PASS: T1_THREE_JOES_PLUMBING_DALLAS_COLLISION_FREE');
  }

  // TEST 2: Post-Authentication Multi-Shop Workspace Switcher (Franchise Owner)
  {
    const challenge = engine.requestPortalLoginCode({
      identifier: '+1 (214) 555-0999',
      host: 'portal.agentangel.io'
    });
    assert.strictEqual(challenge.ok, true);

    const verified = engine.verifyPortalLoginCode({
      identifier: '+1 (214) 555-0999',
      code: challenge._testOtpCode,
      host: 'portal.agentangel.io'
    });
    assert.strictEqual(verified.ok, true);
    assert.strictEqual(verified.status, 'SELECT_WORKSPACE');
    assert.strictEqual(verified.workspaces.length, 2);

    // Selecting an unauthorized workspace must fail closed
    const badSelect = engine.selectWorkspace({
      preAuthToken: verified.preAuthToken,
      tenantId: 'claims_tx_gainsco'
    });
    assert.strictEqual(badSelect.ok, false);
    assert.strictEqual(badSelect.status, 'UNAUTHORIZED_WORKSPACE');

    // Selecting an authorized shop succeeds and mints session cookie
    const goodSelect = engine.selectWorkspace({
      preAuthToken: verified.preAuthToken,
      tenantId: 'tenant_plumb_joes_plumbing_tx_dallas_0899'
    });
    assert.strictEqual(goodSelect.ok, true);
    assert.strictEqual(goodSelect.status, 'AUTHENTICATED');
    assert.strictEqual(goodSelect.tenantId, 'tenant_plumb_joes_plumbing_tx_dallas_0899');
    assert.ok(goodSelect.cookieHeader.includes('HttpOnly; Secure; SameSite=Lax'));
    results.push('PASS: T2_MULTI_SHOP_POST_AUTH_WORKSPACE_SWITCHER');
  }

  // TEST 3: Vanity Subdomains & Silent Anti-Enumeration Redirects
  {
    const dhv = engine.resolvePortalHostContext('dhv.agentangel.io');
    assert.strictEqual(dhv.mode, 'VANITY_TENANT');
    assert.strictEqual(dhv.tenantId, 'tenant_dhv_corp');

    const gainsco = engine.resolvePortalHostContext('gainsco.aiagentangel.com');
    assert.strictEqual(gainsco.mode, 'VANITY_TENANT');
    assert.strictEqual(gainsco.tenantId, 'claims_tx_gainsco');

    const gainscoTypo = engine.resolvePortalHostContext('gainsco.aiagentangle.com');
    assert.strictEqual(gainscoTypo.mode, 'VANITY_TENANT');
    assert.strictEqual(gainscoTypo.tenantId, 'claims_tx_gainsco');

    const lonestar = engine.resolvePortalHostContext('lonestar.aiagentangel.com');
    assert.strictEqual(lonestar.mode, 'VANITY_TENANT');
    assert.strictEqual(lonestar.tenantId, 'claims_tx_001_lonestar_tpa');

    const unknownClaims = engine.resolvePortalHostContext('competitor-probe.aiagentangel.com');
    assert.strictEqual(unknownClaims.mode, 'REDIRECT_UNIVERSAL_PORTAL');
    assert.strictEqual(unknownClaims.statusCode, 302);
    assert.strictEqual(unknownClaims.redirectUrl, 'https://portal.aiagentangel.com/login');

    const unknownTrades = engine.resolvePortalHostContext('unknown-plumber.agentangel.io');
    assert.strictEqual(unknownTrades.mode, 'REDIRECT_UNIVERSAL_PORTAL');
    assert.strictEqual(unknownTrades.statusCode, 302);
    assert.strictEqual(unknownTrades.redirectUrl, 'https://portal.agentangel.io/login');
    results.push('PASS: T3_VANITY_SUBDOMAINS_AND_SILENT_302_ANTI_ENUMERATION');
  }

  // TEST 4: Carrier Work-Email Home Realm Discovery (`adjuster@gainsco.com`)
  {
    const req = engine.requestPortalLoginCode({
      identifier: 'any.adjuster@gainsco.com',
      host: 'portal.aiagentangel.com'
    });
    assert.strictEqual(req.ok, true);
    assert.strictEqual(req.deliveryChannel, 'EMAIL_OR_SSO_OTP');

    const ver = engine.verifyPortalLoginCode({
      identifier: 'any.adjuster@gainsco.com',
      code: req._testOtpCode,
      host: 'portal.aiagentangel.com'
    });
    assert.strictEqual(ver.ok, true);
    assert.strictEqual(ver.status, 'AUTHENTICATED');
    assert.strictEqual(ver.tenantId, 'claims_tx_gainsco');
    assert.strictEqual(ver.surface, 'CLAIMS');
    results.push('PASS: T4_CARRIER_EMAIL_HOME_REALM_DISCOVERY');
  }

  // TEST 5: NIST SP 800-63B 5-Attempt Brute-Force Lockout
  {
    const req = engine.requestPortalLoginCode({
      identifier: '(469) 555-0144',
      host: 'portal.agentangel.io'
    });
    assert.strictEqual(req.ok, true);

    for (let i = 1; i <= 5; i++) {
      const bad = engine.verifyPortalLoginCode({
        identifier: '(469) 555-0144',
        code: '000000',
        host: 'portal.agentangel.io'
      });
      assert.strictEqual(bad.ok, false);
      assert.strictEqual(bad.status, 'INVALID_CODE');
    }

    // 6th attempt even with the real code must be locked out (`CHALLENGE_LOCKED`)
    const sixth = engine.verifyPortalLoginCode({
      identifier: '(469) 555-0144',
      code: req._testOtpCode,
      host: 'portal.agentangel.io'
    });
    assert.strictEqual(sixth.ok, false);
    assert.strictEqual(sixth.status, 'CHALLENGE_LOCKED');
    results.push('PASS: T5_NIST_800_63B_5_ATTEMPT_LOCKOUT');
  }

  // TEST 6: 1-Tap SMS Magic Link Minting & Tamper Rejection
  {
    const magic = engine.mintMagicLinkToken({
      tenantId: 'plumber_dfw_001_apex',
      identifier: '+14695550144'
    });
    const verifiedMagic = engine.verifyMagicLinkToken(magic);
    assert.strictEqual(verifiedMagic.ok, true);
    assert.strictEqual(verifiedMagic.tenantId, 'plumber_dfw_001_apex');

    const tampered = magic.slice(0, -3) + 'xyz';
    const rejected = engine.verifyMagicLinkToken(tampered);
    assert.strictEqual(rejected.ok, false);
    assert.strictEqual(rejected.status, 'INVALID_MAGIC_LINK');
    results.push('PASS: T6_MAGIC_LINK_HMAC_VERIFICATION');
  }

  // TEST 7: UI HTML Inspection — Zero Business Dropdown & Brand Compliance
  {
    const htmlPath = path.resolve(__dirname, '../agentangel-io/login.html');
    assert.ok(fs.existsSync(htmlPath), `Missing login.html at ${htmlPath}`);
    const html = fs.readFileSync(htmlPath, 'utf8');

    // Strictly zero <select> dropdowns allowed on the login screen
    assert.strictEqual(/<select\b/i.test(html), false, 'login.html must NOT contain any <select> dropdown');
    assert.ok(html.includes('autocomplete="one-time-code"'), 'login.html must support WebOTP one-time-code');
    assert.ok(html.includes('#172554') && html.includes('#3B82F6') && html.includes('#EEF0F4'), 'Brand tokens missing');
    assert.ok(html.includes('gainsco.aiagentangel.com') && html.includes('dhv.agentangel.io'), 'Vanity host support missing');
    results.push('PASS: T7_LOGIN_HTML_ZERO_DROPDOWN_AND_BRAND_TOKENS');
  }

  // TEST 8: Private NotebookLM SOT & Zero Cross-Tenant Bleed Across Three "Joe's Plumbing" Shops
  {
    const secondListener = require('./second_listener_rag_engine');
    const joesTenants = [
      { id: 'tenant_plumb_joes_plumbing_tx_dallas_0144', expectedFee: '$89', forbiddenFees: ['$119', '$139'], zip: '75225' },
      { id: 'tenant_plumb_joes_plumbing_tx_dallas_0899', expectedFee: '$119', forbiddenFees: ['$89', '$139'], zip: '75208' },
      { id: 'tenant_plumb_joes_plumbing_tx_dallas_0312', expectedFee: '$139', forbiddenFees: ['$89', '$119'], zip: '75214' }
    ];

    for (const shop of joesTenants) {
      const bundle = engine.getTenantBrainSotBundle(shop.id);
      assert.strictEqual(bundle.ok, true, `Expected verified SOT bundle for ${shop.id}`);
      assert.strictEqual(bundle.status, 'VERIFIED_PRIVATE_TENANT_SOT');
      assert.strictEqual(bundle.tenantId, shop.id);
      assert.strictEqual(bundle.notebooklmCollectionId, 'COL-CLIENT-CONSULTING-SOTS');

      const priceAnswer = secondListener.query('What do you charge for a service call?', {
        clientId: shop.id,
        specialist: 'plumbing',
        language: 'en'
      });
      assert.ok(priceAnswer && priceAnswer.matched, `Expected price card match for ${shop.id}`);
      assert.strictEqual(priceAnswer.sourceTier, 'client_sot');
      assert.strictEqual(priceAnswer.clientId, shop.id);
      const spoken = priceAnswer.speechChunks[0].text;
      assert.ok(spoken.includes(shop.expectedFee), `Expected ${shop.id} to quote ${shop.expectedFee}`);
      for (const forbidden of shop.forbiddenFees) {
        assert.strictEqual(
          spoken.includes(forbidden),
          false,
          `Cross-tenant bleed detected: ${shop.id} quoted ${forbidden}`
        );
      }

      const zipAnswer = secondListener.query('What areas and zip codes do you service?', {
        clientId: shop.id,
        specialist: 'plumbing',
        language: 'en'
      });
      assert.ok(zipAnswer && zipAnswer.speechChunks[0].text.includes(shop.zip));
    }

    // Attempt to inject Joe #2's card into a query scoped to Joe #1 — must be blocked by assertTenantCardIsolation
    const joe2Bundle = engine.getTenantBrainSotBundle('tenant_plumb_joes_plumbing_tx_dallas_0899');
    const crossInjectAttempt = secondListener.query('What do you charge for a service call?', {
      clientId: 'tenant_plumb_joes_plumbing_tx_dallas_0144',
      clientCards: joe2Bundle.cards, // Foreign cards belonging to _0899!
      specialist: 'plumbing',
      language: 'en',
      stage: 'intake'
    });
    assert.strictEqual(
      crossInjectAttempt,
      null,
      'Foreign tenant cards must be 100% blocked when card.tenant_id !== requested clientId'
    );

    results.push('PASS: T8_PRIVATE_NOTEBOOKLM_SOT_AND_ZERO_CROSS_TENANT_BLEED');
  }

  // TEST 9: Employee-to-Manager Anti-Backdoor Red-Team Locks (BFLA, BOLA/IDOR, DOM Slicing, Client Role Spoofing)
  {
    const reqRep = engine.requestPortalLoginCode({
      identifier: 'marcus.vance@gainsco.com',
      host: 'gainsco.aiagentangel.com'
    });
    const verRep = engine.verifyPortalLoginCode({
      identifier: 'marcus.vance@gainsco.com',
      code: reqRep._testOtpCode,
      host: 'gainsco.aiagentangel.com'
    });
    assert.strictEqual(verRep.ok, true);
    const repSession = engine.verifySessionToken(verRep.sessionToken);
    assert.strictEqual(repSession.role, 'EMPLOYEE_REP', 'Standard adjuster email must default to least-privilege EMPLOYEE_REP');
    assert.strictEqual(repSession.userId, 'rep_marcus_vance');

    // Backdoor Vector 1: Employee attempts BFLA (calling Manager SLA Threshold Editor or Team Scorecards)
    // Even while spoofing `clientSuppliedRole: 'QA_MANAGER'` (X-Portal-Role / ?role=QA_MANAGER)
    const bflaAttempt1 = engine.authorizeAxirateRouteAccess({
      sessionToken: verRep.sessionToken,
      route: '/api/axirate/sla-weights',
      action: 'EDIT_SLA_THRESHOLDS',
      clientSuppliedRole: 'QA_MANAGER'
    });
    assert.strictEqual(bflaAttempt1.ok, false);
    assert.strictEqual(bflaAttempt1.httpStatus, 403);
    assert.strictEqual(bflaAttempt1.code, 'ERR_BFLA_MANAGER_ROLE_REQUIRED');

    const bflaAttempt2 = engine.authorizeAxirateRouteAccess({
      sessionToken: verRep.sessionToken,
      route: '/api/axirate/team-scorecards',
      action: 'VIEW_TEAM_SCORECARDS'
    });
    assert.strictEqual(bflaAttempt2.ok, false);
    assert.strictEqual(bflaAttempt2.httpStatus, 403);
    assert.strictEqual(bflaAttempt2.code, 'ERR_BFLA_MANAGER_ROLE_REQUIRED');

    // Backdoor Vector 2: Employee attempts BOLA / IDOR (requesting another employee's call/scorecard)
    const bolaAttempt = engine.authorizeAxirateRouteAccess({
      sessionToken: verRep.sessionToken,
      route: '/api/axirate/rep/rep_sarah_jenkins',
      action: 'VIEW_OWN_SCORECARD',
      targetTenantId: 'claims_tx_gainsco',
      targetRepId: 'rep_sarah_jenkins',
      targetRepEmail: 'sarah.jenkins@gainsco.com'
    });
    assert.strictEqual(bolaAttempt.ok, false);
    assert.strictEqual(bolaAttempt.httpStatus, 403);
    assert.strictEqual(bolaAttempt.code, 'ERR_BOLA_UNAUTHORIZED_OBJECT_ACCESS');

    // Backdoor Vector 3: Employee accesses their OWN scorecard -> ALLOWED (200 OK)
    const ownAccess = engine.authorizeAxirateRouteAccess({
      sessionToken: verRep.sessionToken,
      route: '/api/axirate/rep/rep_marcus_vance',
      action: 'VIEW_OWN_SCORECARD',
      targetTenantId: 'claims_tx_gainsco',
      targetRepId: 'rep_marcus_vance',
      targetRepEmail: 'marcus.vance@gainsco.com'
    });
    assert.strictEqual(ownAccess.ok, true);
    assert.strictEqual(ownAccess.httpStatus, 200);

    // Backdoor Vector 4: Server-Side Zero-DOM-Leakage View Slicing
    const axiratePath = path.resolve(__dirname, '../agentangel-io/axirate_human_call_dashboard.html');
    const rawHtml = fs.existsSync(axiratePath) ? fs.readFileSync(axiratePath, 'utf8') : '<button id="btn-sec1">SLA</button><button id="btn-sec2-team">Team</button>';
    const sliced = engine.sliceAxirateDashboardForSession({
      sessionToken: verRep.sessionToken,
      rawHtml,
      calls: [
        { callId: 'CALL-1', tenantId: 'claims_tx_gainsco', repId: 'rep_marcus_vance', score: 88, hrPipConfidentialNotes: 'Confidential HR Warning' },
        { callId: 'CALL-2', tenantId: 'claims_tx_gainsco', repId: 'rep_sarah_jenkins', score: 96 },
        { callId: 'CALL-3', tenantId: 'claims_tx_001_lonestar_tpa', repId: 'rep_marcus_vance', score: 91 }
      ],
      scorecards: [
        { repId: 'rep_marcus_vance', tenantId: 'claims_tx_gainsco', avgScore: 88 },
        { repId: 'rep_sarah_jenkins', tenantId: 'claims_tx_gainsco', avgScore: 96 }
      ]
    });
    assert.strictEqual(sliced.ok, true);
    assert.strictEqual(sliced.visibleCalls.length, 1, 'Employee must ONLY receive their own call rows inside their tenant');
    assert.strictEqual(sliced.visibleCalls[0].callId, 'CALL-1');
    assert.strictEqual(sliced.visibleCalls[0].hrPipConfidentialNotes, undefined, 'API3 property-level filter must strip confidential HR PIP notes');
    assert.strictEqual(sliced.visibleScorecards.length, 1);
    assert.strictEqual(sliced.slicedHtml.includes('id="btn-sec2-team"'), false, 'Manager Team Scorecard button must be physically stripped from employee HTML');
    assert.strictEqual(sliced.slicedHtml.includes('id="btn-sec1"'), false, 'Manager SLA Editor button must be physically stripped from employee HTML');
    assert.ok(engine.securityAuditLog.length >= 3, 'Tamper-evident hash-chained security audit log must record every blocked escalation attempt');

    results.push('PASS: T9_EMPLOYEE_TO_MANAGER_ANTI_BACKDOOR_RBAC_AND_DOM_SLICING');
  }

  // TEST 10: Enterprise SSO (Okta OIDC / Entra ID SAML 2.0) + IdP Group-to-Role Lock
  {
    const ssoInit = engine.initiateEnterpriseSsoFlow({
      email: 'elena.rostova@gainsco.com',
      host: 'portal.aiagentangel.com'
    });
    assert.strictEqual(ssoInit.ok, true);
    assert.strictEqual(ssoInit.status, 'SSO_REDIRECT_REQUIRED');
    assert.strictEqual(ssoInit.ssoEnabled, true);
    assert.strictEqual(ssoInit.tenantId, 'claims_tx_gainsco');
    assert.strictEqual(ssoInit.idpProvider, 'Okta_OIDC_Enterprise');

    // Verify SSO callback for a QA Manager via IdP group ['Claims-QA-Managers']
    const ssoManagerCallback = engine.verifyEnterpriseSsoAssertion({
      ssoStateToken: ssoInit.ssoStateToken,
      assertedEmail: 'elena.rostova@gainsco.com',
      idpGroups: ['Claims-QA-Managers'],
      codeVerifier: ssoInit.codeVerifier
    });
    assert.strictEqual(ssoManagerCallback.ok, true);
    assert.strictEqual(ssoManagerCallback.status, 'AUTHENTICATED_VIA_SSO');
    assert.strictEqual(ssoManagerCallback.role, 'QA_MANAGER');
    assert.strictEqual(ssoManagerCallback.permissions.editSlaThresholds, true);
    assert.strictEqual(ssoManagerCallback.permissions.viewTeamScorecards, true);

    // Cross-tenant domain spoofing on SSO callback must fail closed
    const ssoSpoofAttempt = engine.verifyEnterpriseSsoAssertion({
      ssoStateToken: ssoInit.ssoStateToken,
      assertedEmail: 'attacker@evil-domain.com',
      idpGroups: ['Claims-Admins'],
      codeVerifier: ssoInit.codeVerifier
    });
    assert.strictEqual(ssoSpoofAttempt.ok, false);
    assert.strictEqual(ssoSpoofAttempt.status, 'CROSS_TENANT_SSO_DOMAIN_MISMATCH');

    results.push('PASS: T10_ENTERPRISE_SSO_OIDC_SAML2_AND_IDP_ROLE_MAPPING');
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        suite: 'test_portal_login_and_tenant_resolution',
        totalPassed: results.length,
        results
      },
      null,
      2
    )
  );
}

runAllTests();
