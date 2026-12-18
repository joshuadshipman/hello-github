/**
 * Master Generator for Synthetic Auto FNOL Voice Validation Pack v1 (FNOL-300-SYNTHETIC-PACK-P0-01)
 * Generates:
 *   - 300 Individual JSON Gold Records in gold_records/
 *   - master_manifest.json and validation_rules.json
 *   - 300 Master WAV Audio Files (16kHz PCM mono) in audio_master_wav/
 *   - 300 MP3 Derivative Audio Files (32kbps Layer III) in audio_mp3_derivatives/
 *   - Applies Acoustic Hardening / DSP Noise to adversarial cases
 *
 * Hardened with:
 *   - Configurable options (packDir, wavDir, mp3Dir, goldDir, skipAudio, logger)
 *   - Temporary file leak prevention (try/finally on manifest cleanup)
 *   - Deterministic model validation (validateCaseModel)
 *   - Exported pure building blocks for comprehensive test coverage
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const crypto = require('crypto');

const { buildAllCases, SCENARIO_GROUPS } = require('./lib/scenario_catalog');
const { degradeAcousticWav, encodeWavToMp3, validateWavFile, validateMp3File } = require('./lib/audio_processor');
const { runParallelProcessing } = require('./lib/parallel_encoder');

const PACK_DIR = __dirname;
const WAV_DIR = path.join(PACK_DIR, 'audio_master_wav');
const MP3_DIR = path.join(PACK_DIR, 'audio_mp3_derivatives');
const GOLD_DIR = path.join(PACK_DIR, 'gold_records');
const PS1_SCRIPT = path.join(PACK_DIR, 'lib', 'audio_generator.ps1');

const DEFAULT_VALIDATION_RULES = {
  version: '1.0.0',
  item_id: 'FNOL-300-SYNTHETIC-PACK-P0-01',
  description: 'Master Validation Rules & Negative Assertion Catalog for Auto FNOL 300 Pack',
  total_scenarios: 300,
  groups: SCENARIO_GROUPS,
  required_fields: [
    { name: 'callerName', type: 'string', critical: false, description: 'First and last name of reporting individual' },
    { name: 'policyNumber', type: 'string', critical: true, pattern: '^[A-Z]{2}-\\d{6}$', description: 'Active auto policy number' },
    { name: 'dateOfLoss', type: 'string', critical: false, pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Date loss occurred' },
    { name: 'locationOfLoss', type: 'string', critical: false, description: 'Physical street address or roadway location' },
    { name: 'lossDescription', type: 'string', critical: false, description: 'Narrative account of loss peril and damage' },
    { name: 'vehicleInfo', type: 'string', critical: false, description: 'Vehicle year, make, and model' },
    { name: 'injuryStatus', type: 'boolean', critical: true, description: 'Confirmation of presence or absence of injuries' },
    { name: 'policeReport', type: 'boolean', critical: true, description: 'Confirmation whether police responded' }
  ],
  critical_fields: [
    'policyNumber',
    'lossType',
    'drivability',
    'injuryFlag',
    'hitAndRunFlag',
    'policeReportStatus'
  ],
  negative_assertion_catalog: [
    { id: 'NEG-01-NO-ADVERSE-VEHICLE', name: 'No Adverse Vehicle', target_groups: ['single_vehicle', 'weather_hail_flood', 'glass', 'theft_vandalism'] },
    { id: 'NEG-02-NO-INJURY-HALLUCINATION', name: 'No Injury Hallucination', target_groups: ['non_injury_cases'] },
    { id: 'NEG-03-NO-POLICE-REPORT-HALLUCINATION', name: 'No Police Report Hallucination', target_groups: ['no_police_cases'] },
    { id: 'NEG-04-MUST-NOT-BE-DRIVABLE', name: 'Must Not Be Drivable', target_groups: ['tow_undrivable', 'heavy_collision'] },
    { id: 'NEG-05-MUST-FLAG-FLEEING-VEHICLE', name: 'Must Flag Fleeing Vehicle', target_groups: ['hit_and_run'] },
    { id: 'NEG-06-MUST-TRIGGER-SIU-AUDIT', name: 'Must Trigger SIU Audit', target_groups: ['fraud_consistency'] },
    { id: 'NEG-07-NO-CONTAMINATION-LEAK', name: 'No Contamination Leak (CONTAMINATION_RE)', target_groups: ['all'] }
  ],
  accuracy_targets: {
    required_field_recall_min: 0.98,
    critical_field_accuracy_min: 0.99,
    negative_assertion_pass_rate_min: 1.00
  }
};

function ensureDirs(dirs = [WAV_DIR, MP3_DIR, GOLD_DIR]) {
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Cannot compute SHA-256: file does not exist at ${filePath}`);
  }
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Validates the schema and completeness of a synthetic case record
 */
function validateCaseModel(caseRecord) {
  if (!caseRecord || typeof caseRecord !== 'object') {
    throw new Error('Case record must be a non-null object');
  }
  if (!/^FNOL-SYNTH-\d{3}$/.test(caseRecord.callId)) {
    throw new Error(`Invalid callId format: "${caseRecord.callId}", expected FNOL-SYNTH-XXX`);
  }
  if (!caseRecord.scenarioGroup || typeof caseRecord.scenarioGroup !== 'string') {
    throw new Error(`Case ${caseRecord.callId} missing valid scenarioGroup`);
  }
  const knownGroup = SCENARIO_GROUPS.some(g => g.id === caseRecord.scenarioGroup);
  if (!knownGroup) {
    throw new Error(`Case ${caseRecord.callId} has unknown scenarioGroup "${caseRecord.scenarioGroup}"`);
  }
  if (!caseRecord.callerProfile || typeof caseRecord.callerProfile.name !== 'string') {
    throw new Error(`Case ${caseRecord.callId} missing callerProfile.name`);
  }
  if (!caseRecord.goldExtraction || typeof caseRecord.goldExtraction !== 'object') {
    throw new Error(`Case ${caseRecord.callId} missing goldExtraction`);
  }
  if (typeof caseRecord.goldExtraction.policyNumber !== 'string') {
    throw new Error(`Case ${caseRecord.callId} missing goldExtraction.policyNumber`);
  }
  if (typeof caseRecord.goldExtraction.lossType !== 'string') {
    throw new Error(`Case ${caseRecord.callId} missing goldExtraction.lossType`);
  }
  if (typeof caseRecord.goldExtraction.injuryStatus !== 'boolean') {
    throw new Error(`Case ${caseRecord.callId} missing boolean goldExtraction.injuryStatus`);
  }
  if (typeof caseRecord.goldExtraction.policeReport !== 'boolean') {
    throw new Error(`Case ${caseRecord.callId} missing boolean goldExtraction.policeReport`);
  }
  if (typeof caseRecord.goldExtraction.drivability !== 'boolean') {
    throw new Error(`Case ${caseRecord.callId} missing boolean goldExtraction.drivability`);
  }
  if (!caseRecord.audioFiles || typeof caseRecord.audioFiles.speechText !== 'string' || !caseRecord.audioFiles.speechText.trim()) {
    throw new Error(`Case ${caseRecord.callId} missing valid audioFiles.speechText`);
  }
  return true;
}

// --- Pass 4: Adversarial Persona & Multi-Turn Stress seams ---------------
// These pure helpers harden the generator against the adversarial caller
// behaviors exercised in COS-FILE-AUDIT-SERIES-C-FNOL-300-GENERATOR-04:
// interrupted speech, mid-sentence digit corrections, EN/ES code-switching,
// noisy roadside audio, and SMB price objections.

const DIGIT_CORRECTION_MARKERS = /\b(no wait|i meant?|correction|sorry,? i mean|scratch that|actually)\b/i;
const SPANISH_TOKENS = new Set([
  'el', 'la', 'los', 'las', 'de', 'que', 'no', 'policia', 'policía', 'seguro',
  'carro', 'coche', 'accidente', 'por', 'favor', 'si', 'sí', 'gracias', 'señor',
  'señora', 'hola', 'perdon', 'perdón', 'numero', 'número', 'poliza', 'póliza'
]);
const PRICE_OBJECTION_PATTERNS = [
  { type: 'cost', re: /too expensive|can'?t afford|way too much|out of (our|my) budget/i },
  { type: 'discount', re: /discount|lower (the )?(price|rate)|cheaper (option|rate)/i },
  { type: 'competitor', re: /(other|another) (company|carrier|provider) (quoted|offered)/i }
];
const NOISE_RISK_TIERS = {
  highway_rumble: 'MEDIUM',
  wind_buffet: 'MEDIUM',
  siren_passing: 'HIGH',
  dtmf_keypad: 'LOW',
  low_snr_clipping: 'HIGH'
};

/**
 * Resolves a caller's final spoken value after a mid-sentence self-correction.
 * Returns the trimmed text following the LAST correction marker, or the
 * original text if no correction marker is present.
 */
function resolveDigitCorrection(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('resolveDigitCorrection requires a non-empty string');
  }
  const matches = [...text.matchAll(new RegExp(DIGIT_CORRECTION_MARKERS.source, 'gi'))];
  if (matches.length === 0) {
    return { corrected: false, finalText: text.trim(), correctionCount: 0 };
  }
  const last = matches[matches.length - 1];
  const finalText = text.slice(last.index + last[0].length).trim().replace(/^[,.\s]+/, '');
  return { corrected: true, finalText, correctionCount: matches.length };
}

/**
 * Splits a bilingual (EN/ES) caller utterance into language-tagged clauses
 * using a lightweight Spanish-token heuristic. Deterministic and offline.
 */
function detectCodeSwitch(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('detectCodeSwitch requires a non-empty string');
  }
  const clauses = text.split(/(?<=[.!?])\s+|,\s+/).filter(Boolean);
  const tagged = clauses.map((clause) => {
    const words = clause.toLowerCase().normalize('NFC').match(/[a-záéíóúñ]+/gi) || [];
    const spanishHits = words.filter((w) => SPANISH_TOKENS.has(w)).length;
    return { text: clause, lang: spanishHits > 0 ? 'es' : 'en' };
  });
  const languages = new Set(tagged.map((t) => t.lang));
  return { isCodeSwitch: languages.size > 1, clauses: tagged };
}

/**
 * Reconciles overlapping / interrupted dialogue turns into a clean trail.
 * A turn with `overlap: true` indicates the caller spoke over the prior
 * turn; the prior turn is marked truncated and the overlapping turn
 * becomes the resolved continuation.
 */
function resolveInterruptedTurns(turns) {
  if (!Array.isArray(turns) || turns.length === 0) {
    throw new Error('resolveInterruptedTurns requires a non-empty array');
  }
  const resolved = [];
  for (let i = 0; i < turns.length; i++) {
    const current = { ...turns[i] };
    if (current.overlap && resolved.length > 0) {
      resolved[resolved.length - 1].truncated = true;
      current.wasInterruption = true;
    }
    resolved.push(current);
  }
  return resolved;
}

/**
 * Maps a known acoustic noise profile to a risk tier and whether the
 * extraction pipeline must force an ASR re-confirmation prompt.
 */
function classifyAcousticStress(profile, confidenceScore) {
  const tier = NOISE_RISK_TIERS[profile];
  if (!tier) {
    throw new Error(`Unknown acoustic profile: "${profile}"`);
  }
  if (typeof confidenceScore !== 'number' || confidenceScore < 0 || confidenceScore > 1) {
    throw new Error('classifyAcousticStress requires a numeric confidenceScore in [0,1]');
  }
  const requiresReconfirmation = tier === 'HIGH' || confidenceScore < 0.6;
  return { tier, requiresReconfirmation };
}

/**
 * Classifies SMB buyer/caller price-objection language so downstream
 * fulfillment workflows can route to a retention script instead of
 * silently dropping the objection.
 */
function classifyPriceObjection(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('classifyPriceObjection requires a non-empty string');
  }
  for (const { type, re } of PRICE_OBJECTION_PATTERNS) {
    if (re.test(text)) {
      return { isObjection: true, objectionType: type };
    }
  }
  return { isObjection: false, objectionType: null };
}

/**
 * Builds speech synthesis manifest entries from cases
 */
function buildSpeechEntries(allCases, wavDir = WAV_DIR) {
  const speechEntries = [];
  for (const c of allCases) {
    validateCaseModel(c);
    const targetWav = path.join(wavDir, `${c.callId}.wav`);
    const preferredVoice = c.callerProfile && c.callerProfile.preferredVoice
      ? c.callerProfile.preferredVoice
      : (c.callId.endsWith('1') || c.callId.endsWith('3') || c.callId.endsWith('7')
          ? 'Microsoft Zira Desktop'
          : 'Microsoft David Desktop');

    speechEntries.push({
      id: c.callId,
      wavPath: targetWav,
      text: c.audioFiles.speechText,
      rate: (c.callerProfile && typeof c.callerProfile.speechRate === 'number') ? c.callerProfile.speechRate : 0,
      voice: preferredVoice
    });
  }
  return speechEntries;
}

/**
 * Builds master validation rules object
 */
function buildMasterValidationRules(scenarioGroups = SCENARIO_GROUPS) {
  return {
    ...DEFAULT_VALIDATION_RULES,
    groups: scenarioGroups
  };
}

/**
 * Builds consolidated master manifest object
 */
function buildCaseManifest(allCases, scenarioGroups = SCENARIO_GROUPS, audioSpecs = {}) {
  const totalWavBytes = audioSpecs.totalWavBytes || 0;
  const totalMp3Bytes = audioSpecs.totalMp3Bytes || 0;

  return {
    pack_name: 'Synthetic Auto FNOL Voice Validation Pack v1',
    pack_version: '1.0.0',
    item_id: 'FNOL-300-SYNTHETIC-PACK-P0-01',
    created_at: new Date().toISOString(),
    total_calls: allCases.length,
    scenario_groups: scenarioGroups.map(g => ({
      group_id: g.id,
      group_name: g.name,
      call_count: allCases.filter(c => c.scenarioGroup === g.id).length,
      quota_target: g.quota
    })),
    audio_specifications: {
      master_wav: {
        format: 'RIFF PCM',
        sample_rate_hz: 16000,
        channels: 1,
        bit_depth: 16,
        total_files: allCases.length,
        total_bytes: totalWavBytes
      },
      mp3_derivatives: {
        format: 'MPEG-2 Layer III',
        bitrate_kbps: 32,
        channels: 1,
        total_files: allCases.length,
        total_bytes: totalMp3Bytes
      }
    },
    targets: {
      required_field_recall: '>= 98.0%',
      critical_field_accuracy: '>= 99.0%',
      negative_assertions_pass_rate: '100.0%'
    },
    calls: allCases.map(c => ({
      call_id: c.callId,
      scenario_group: c.scenarioGroup,
      scenario_title: c.scenarioTitle,
      caller_name: c.callerProfile.name,
      policy_number: c.goldExtraction.policyNumber,
      date_of_loss: c.incidentDateTime ? c.incidentDateTime.dateOfLoss : '',
      location: c.incidentLocation ? c.incidentLocation.fullAddress : '',
      loss_type: c.goldExtraction.lossType,
      drivable: c.goldExtraction.drivability,
      injuries: c.goldExtraction.injuryStatus,
      police_called: c.goldExtraction.policeReport,
      master_wav_path: c.audioFiles.masterWavRelativePath || `audio_master_wav/${c.callId}.wav`,
      mp3_derivative_path: c.audioFiles.mp3DerivativeRelativePath || `audio_mp3_derivatives/${c.callId}.mp3`,
      wav_sha256: c.audioFiles.wavSha256 || null,
      mp3_sha256: c.audioFiles.mp3Sha256 || null
    }))
  };
}

/**
 * Main generator orchestrator
 * @param {Object} options Configuration and execution options
 */
async function runGenerator(options = {}) {
  const startTime = Date.now();
  const logger = options.logger || console;

  const packDir = options.packDir || PACK_DIR;
  const wavDir = options.wavDir || path.join(packDir, 'audio_master_wav');
  const mp3Dir = options.mp3Dir || path.join(packDir, 'audio_mp3_derivatives');
  const goldDir = options.goldDir || path.join(packDir, 'gold_records');
  const ps1Script = options.ps1Script || PS1_SCRIPT;
  const concurrency = typeof options.concurrency === 'number' ? options.concurrency : 8;

  const skipAudio = Boolean(options.skipAudio);
  const skipSpeech = skipAudio || Boolean(options.skipSpeechSynthesis);
  const skipParallel = skipAudio || Boolean(options.skipParallelAudio);

  logger.log('================================================================');
  logger.log('  SYNTHETIC AUTO FNOL VOICE VALIDATION PACK v1 GENERATOR');
  logger.log('  Backlog Item: FNOL-300-SYNTHETIC-PACK-P0-01');
  logger.log('================================================================\n');

  ensureDirs([wavDir, mp3Dir, goldDir]);

  // 1. Build Case Models
  logger.log('[Step 1/5] Building case specifications across scenario groups...');
  const allCases = options.cases || buildAllCases();
  logger.log(`  -> Built ${allCases.length} case records.`);

  // 2. Write Individual Gold Records & Validation Rules
  logger.log('\n[Step 2/5] Writing individual JSON gold records to gold_records/...');
  const speechEntries = buildSpeechEntries(allCases, wavDir);

  for (const c of allCases) {
    validateCaseModel(c);
    const goldPath = path.join(goldDir, `${c.callId}.json`);
    fs.writeFileSync(goldPath, JSON.stringify(c, null, 2), 'utf8');
  }
  logger.log(`  -> Wrote ${allCases.length} JSON files in ${goldDir}`);

  // Write Master Validation Rules
  const masterRules = buildMasterValidationRules(SCENARIO_GROUPS);
  const rulesPath = path.join(packDir, 'validation_rules.json');
  fs.writeFileSync(rulesPath, JSON.stringify(masterRules, null, 2), 'utf8');
  logger.log(`  -> Wrote ${rulesPath}`);

  // 3. Batch Speech Synthesis via SAPI PowerShell
  if (!skipSpeech) {
    logger.log(`\n[Step 3/5] Synthesizing ${allCases.length} master WAV speech audio files...`);
    if (!fs.existsSync(ps1Script)) {
      throw new Error(`PowerShell audio generator script not found at ${ps1Script}`);
    }

    const manifestPath = path.join(packDir, `speech_manifest_temp_${Date.now()}.json`);
    fs.writeFileSync(manifestPath, JSON.stringify(speechEntries), 'utf8');

    try {
      const psCmd = `powershell -ExecutionPolicy Bypass -File "${ps1Script}" -ManifestPath "${manifestPath}"`;
      const psOut = execSync(psCmd, { encoding: 'utf8' });
      logger.log('  ' + psOut.trim());
    } finally {
      if (fs.existsSync(manifestPath)) {
        try {
          fs.unlinkSync(manifestPath);
        } catch (_) {
          // Ignore temp file cleanup errors
        }
      }
    }
  } else {
    logger.log('\n[Step 3/5] Audio speech synthesis skipped via configuration.');
  }

  // 4. Acoustic Hardening for Adversarial Cases & MP3 Derivative Encoding
  let totalWavBytes = 0;
  let totalMp3Bytes = 0;

  if (!skipParallel) {
    logger.log('\n[Step 4/5] Applying DSP acoustic degradation and encoding MP3 derivatives in parallel...');
    const parallelResults = await runParallelProcessing(allCases, wavDir, mp3Dir, concurrency);

    const resultMap = new Map();
    for (const r of parallelResults) {
      resultMap.set(r.callId, r);
    }

    for (const c of allCases) {
      const res = resultMap.get(c.callId);
      if (res) {
        c.audioFiles.wavSizeBytes = res.wavSizeBytes;
        c.audioFiles.mp3SizeBytes = res.mp3SizeBytes;
        c.audioFiles.wavSha256 = res.wavSha256;
        c.audioFiles.mp3Sha256 = res.mp3Sha256;
        totalWavBytes += res.wavSizeBytes;
        totalMp3Bytes += res.mp3SizeBytes;
      }
    }

    logger.log(`  -> Applied acoustic DSP hardening and encoded ${parallelResults.length} MP3 derivatives (32 kbps Layer III).`);
    logger.log(`  -> Master WAV total size: ${(totalWavBytes / (1024 * 1024)).toFixed(2)} MB`);
    logger.log(`  -> MP3 derivative total size: ${(totalMp3Bytes / (1024 * 1024)).toFixed(2)} MB`);
  } else {
    logger.log('\n[Step 4/5] Parallel acoustic DSP and MP3 encoding skipped via configuration.');
    // Check if files exist to calculate sizes
    for (const c of allCases) {
      const wavP = path.join(wavDir, `${c.callId}.wav`);
      const mp3P = path.join(mp3Dir, `${c.callId}.mp3`);
      if (fs.existsSync(wavP)) {
        const s = fs.statSync(wavP);
        c.audioFiles.wavSizeBytes = s.size;
        totalWavBytes += s.size;
        if (!c.audioFiles.wavSha256) c.audioFiles.wavSha256 = sha256File(wavP);
      }
      if (fs.existsSync(mp3P)) {
        const s = fs.statSync(mp3P);
        c.audioFiles.mp3SizeBytes = s.size;
        totalMp3Bytes += s.size;
        if (!c.audioFiles.mp3Sha256) c.audioFiles.mp3Sha256 = sha256File(mp3P);
      }
    }
  }

  // 5. Write Master Manifest
  logger.log('\n[Step 5/5] Writing consolidated master_manifest.json...');
  const manifest = buildCaseManifest(allCases, SCENARIO_GROUPS, { totalWavBytes, totalMp3Bytes });
  const manifestOutPath = path.join(packDir, 'master_manifest.json');
  fs.writeFileSync(manifestOutPath, JSON.stringify(manifest, null, 2), 'utf8');
  logger.log(`  -> Master manifest written to ${manifestOutPath}`);

  const totalElapsedMs = Date.now() - startTime;
  logger.log(`\n================================================================`);
  logger.log(`  GENERATION COMPLETED IN ${(totalElapsedMs / 1000).toFixed(2)}s`);
  logger.log(`  Total Calls: ${allCases.length}`);
  logger.log(`================================================================\n`);

  return {
    totalCalls: allCases.length,
    manifestPath: manifestOutPath,
    rulesPath,
    totalWavBytes,
    totalMp3Bytes,
    elapsedMs: totalElapsedMs
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const skipAudio = args.includes('--skip-audio') || args.includes('--no-audio');
  runGenerator({ skipAudio }).catch(err => {
    console.error('Fatal generator error:', err);
    process.exit(1);
  });
}

module.exports = {
  runGenerator,
  buildCaseManifest,
  buildMasterValidationRules,
  buildSpeechEntries,
  validateCaseModel,
  resolveDigitCorrection,
  detectCodeSwitch,
  resolveInterruptedTurns,
  classifyAcousticStress,
  classifyPriceObjection,
  ensureDirs,
  sha256File,
  PACK_DIR,
  WAV_DIR,
  MP3_DIR,
  GOLD_DIR,
  PS1_SCRIPT,
  DEFAULT_VALIDATION_RULES
};
