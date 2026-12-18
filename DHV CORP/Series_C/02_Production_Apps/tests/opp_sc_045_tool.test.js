'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  VOICE_ACRONYMS,
  integerToWords,
  lintVoicePrompt,
  optimizeVoicePrompt,
  adaptPromptForProvider,
  createTenantVoiceConfig,
  generateHNRequestorProposal,
  SPECIALIST_PRESETS,
  DEFAULT_WHITE_LABEL_CONFIG,
  VOICE_PROVIDERS
} = require('./opp_sc_045_tool');

test('integerToWords correctly translates numbers to spoken English', () => {
  assert.equal(integerToWords(0), 'zero');
  assert.equal(integerToWords(7), 'seven');
  assert.equal(integerToWords(14), 'fourteen');
  assert.equal(integerToWords(25), 'twenty five');
  assert.equal(integerToWords(100), 'one hundred');
  assert.equal(integerToWords(250), 'two hundred and fifty');
  assert.equal(integerToWords(1500), 'one thousand five hundred');
});

test('lintVoicePrompt identifies voice anti-patterns and scores appropriately', () => {
  // Test empty prompt
  const emptyRes = lintVoicePrompt('');
  assert.equal(emptyRes.valid, false);
  assert.equal(emptyRes.score, 0);

  // Test slop prompt with markdown, emojis, currency, and unexpanded acronyms
  const messyPrompt = `
# Customer Service Bot 🚀
**Welcome to our portal!**
Please pay $50 for HVAC service or visit [our site](https://example.com).
* Step 1: Give us your VIN
* Step 2: As an AI language model, how may I assist you today?
`;

  const messyRes = lintVoicePrompt(messyPrompt);
  assert.equal(messyRes.valid, false);
  assert.ok(messyRes.score < 70, `Score should be < 70, got ${messyRes.score}`);

  const rulesTriggered = messyRes.issues.map((i) => i.rule);
  assert.ok(rulesTriggered.includes('no_headers'));
  assert.ok(rulesTriggered.includes('no_bold'));
  assert.ok(rulesTriggered.includes('no_markdown_links'));
  assert.ok(rulesTriggered.includes('no_bullet_points'));
  assert.ok(rulesTriggered.includes('no_emojis'));
  assert.ok(rulesTriggered.includes('spoken_currency'));
  assert.ok(rulesTriggered.includes('expand_acronyms'));
  assert.ok(rulesTriggered.includes('no_robotic_pleasantries'));
});

test('lintVoicePrompt validates a clean voice prompt with high score', () => {
  const cleanPrompt = `
You are the intake assistant for emergency repairs.
Respond in one or two sentences per conversational turn. Keep answers brief and clear.
If the caller interrupts, yield immediately.
Always confirm details before proceeding to the next step.
`.trim();

  const res = lintVoicePrompt(cleanPrompt);
  assert.equal(res.valid, true);
  assert.ok(res.score >= 80, `Expected score >= 80, got ${res.score}`);
});

test('optimizeVoicePrompt removes visual markdown, strips emojis, and refactors text for TTS', () => {
  const input = `
# Welcome
**Emergency Dispatch** for $250! 🛠️
* Call for HVAC service immediately.
Policy under VIN \`123456\` with 15% discount.
`.trim();

  const output = optimizeVoicePrompt(input);

  assert.ok(!output.includes('#'), 'Should not contain headers');
  assert.ok(!output.includes('**'), 'Should not contain bold markers');
  assert.ok(!output.includes('`'), 'Should not contain backticks');
  assert.ok(!output.includes('🛠️'), 'Should not contain emojis');
  assert.ok(output.includes('two hundred and fifty dollars'), 'Should expand currency to words');
  assert.ok(output.includes('H-V-A-C'), 'Should expand HVAC acronym');
  assert.ok(output.includes('V-I-N'), 'Should expand VIN acronym');
  assert.ok(output.includes('15 percent'), 'Should format percent');
  assert.ok(output.includes('VOICE CONVERSATIONAL DIRECTIVES:'), 'Should inject directives');
});

test('adaptPromptForProvider formats prompts for all supported voice engines', () => {
  const base = 'You are the dispatcher. Ask the caller for their emergency address.';

  // OpenAI Realtime
  const openai = adaptPromptForProvider(base, VOICE_PROVIDERS.OPENAI_REALTIME);
  assert.equal(openai.provider, 'openai_realtime');
  assert.ok(openai.session_config.modalities.includes('audio'));
  assert.ok(openai.session_config.instructions.includes('dispatcher'));

  // Cartesia Sonic
  const cartesia = adaptPromptForProvider(base, VOICE_PROVIDERS.CARTESIA_SONIC);
  assert.equal(cartesia.provider, 'cartesia_sonic');
  assert.equal(cartesia.tts_settings.model_id, 'sonic-english');

  // ElevenLabs
  const eleven = adaptPromptForProvider(base, VOICE_PROVIDERS.ELEVENLABS_CONV);
  assert.equal(eleven.provider, 'elevenlabs_conversational');
  assert.ok(eleven.agent_config.first_message);

  // Deepgram
  const deepgram = adaptPromptForProvider(base, VOICE_PROVIDERS.DEEPGRAM_AGENT);
  assert.equal(deepgram.provider, 'deepgram_voice_agent');
  assert.equal(deepgram.stt.model, 'nova-2-phonecall');

  // Groq / Cerebras
  const groq = adaptPromptForProvider(base, VOICE_PROVIDERS.GROQ_CEREBRAS);
  assert.equal(groq.provider, 'groq_cerebras_voice');
  assert.ok(groq.system.includes('Sub-Second TTFT Rule'));

  // Unsupported provider throws
  assert.throws(() => {
    adaptPromptForProvider(base, 'non_existent_engine');
  }, /Unsupported voice provider/);
});

test('SPECIALIST_PRESETS includes required vertical configurations', () => {
  const requiredVerticals = ['auto_claims', 'hvac', 'plumbing', 'legal_pi'];
  requiredVerticals.forEach((v) => {
    const preset = SPECIALIST_PRESETS[v];
    assert.ok(preset, `Preset for ${v} should exist`);
    assert.ok(preset.specialistId, `${v} missing specialistId`);
    assert.ok(preset.telephonyDID, `${v} missing telephonyDID`);
    assert.ok(preset.systemPrompt, `${v} missing systemPrompt`);
  });

  // Verify auto_claims compliance disclaimer
  assert.ok(
    SPECIALIST_PRESETS.auto_claims.legalClassification.includes('§4101 Administrative Intake Conduit'),
    'Auto claims must cite §4101 conduit'
  );
});

test('createTenantVoiceConfig merges overrides while preserving brand law defaults', () => {
  const tenant = createTenantVoiceConfig({
    tenantId: 'custom-hvac-client',
    operatingHours: {
      timezone: 'America/New_York'
    }
  });

  assert.equal(tenant.tenantId, 'custom-hvac-client');
  assert.equal(tenant.operatingHours.timezone, 'America/New_York');
  // Brand colors default preserved
  assert.equal(tenant.brand.primaryColor, '#172554');
  assert.equal(tenant.brand.sapphireAccent, '#3B82F6');
  assert.equal(tenant.brand.platinumBackground, '#EEF0F4');
});

test('generateHNRequestorProposal produces valid staged draft under Gate 3', () => {
  const proposal = generateHNRequestorProposal();
  assert.equal(proposal.status, 'DRAFT_ONLY_STAGED_UNDER_GATE_3');
  assert.ok(proposal.targetSignal.includes('Speko (YC S26)'));
  assert.ok(proposal.commercialTier.stripeCheckoutUrl.startsWith('https://buy.stripe.com/'));
  assert.ok(proposal.stagedCommentary.includes('Q1:'));
  assert.ok(proposal.stagedCommentary.includes('Q4:'));
});

test('CLI smoke test runs --hn-draft and --preset auto_claims without error', () => {
  const scriptPath = path.resolve(__dirname, 'opp_sc_045_tool.js');

  const hnOutput = execFileSync('node', [scriptPath, '--hn-draft'], { encoding: 'utf8' });
  const hnParsed = JSON.parse(hnOutput);
  assert.equal(hnParsed.status, 'DRAFT_ONLY_STAGED_UNDER_GATE_3');

  const presetOutput = execFileSync('node', [scriptPath, '--preset', 'auto_claims'], { encoding: 'utf8' });
  const presetParsed = JSON.parse(presetOutput);
  assert.equal(presetParsed.specialistId, 'aa_auto_claims_fnol');
});
