'use strict';

const fs = require('fs');
const path = require('path');

// Resolve DHV CORP root dynamically
function findDhvRoot() {
    let curr = __dirname;
    for (let i = 0; i < 5; i++) {
        if (fs.existsSync(path.join(curr, 'Agents', 'Voice_Infrastructure'))) {
            return curr;
        }
        const parent = path.dirname(curr);
        if (parent === curr) break;
        curr = parent;
    }
    return path.resolve(__dirname, '../../../..');
}

const DHV_ROOT = findDhvRoot();

// Load authoritative registry
const REGISTRY_PATH = path.join(__dirname, 'chat_persona_registry.json');
if (!fs.existsSync(REGISTRY_PATH)) {
    throw new Error(`Authoritative chat_persona_registry.json missing at: ${REGISTRY_PATH}`);
}

const REGISTRY_DATA = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
const PERSONAS = REGISTRY_DATA.personas || {};

// Dynamically construct PERSONA_PATHS from registry
const PERSONA_PATHS = {};
for (const [key, entry] of Object.entries(PERSONAS)) {
    PERSONA_PATHS[key] = path.join(DHV_ROOT, entry.prompt_path);
}

const WEBCHAT_SUFFIX = `\n\n---\n## WEBCHAT INTERFACE MANDATES\n- You are currently responding in a webchat widget on the demo website.\n- Keep your responses concise, empathetic, and professional (max 2-4 sentences per turn).\n- Format text cleanly for chat bubbles.\n- DO NOT offer or trigger automated phone callbacks or outbound calls.\n- Maintain your strict domain boundaries: capture facts for human review, never make legal/coverage/value determinations, never promise unconfirmed dispatch/trucks. Deflect out-of-scope questions warmly back to your domain.`;

class UnknownPersonaError extends Error {
    constructor(personaKey) {
        super(`Unknown persona requested: ${personaKey}`);
        this.name = 'UnknownPersonaError';
        this.personaKey = personaKey;
        this.code = 'UNKNOWN_PERSONA';
    }
}

// Spanish/code-switched caller terms seen in Mirofish multi-turn adversarial
// transcripts (noisy roadside audio, EN/ES code-switching) mapped onto the
// canonical English registry keys above. Keys here are already diacritic-
// stripped + underscored so they match normalizeKey() output.
const LOCALE_ALIASES = {
    reclamos: 'claims',
    reclamo: 'claims',
    siniestro: 'claims',
    siniestros: 'claims',
    plomeria: 'plumbing',
    fontaneria: 'plumbing',
    electricidad: 'electrical',
    electricista: 'electrical',
    techado: 'roofing',
    techos: 'roofing',
    aire_acondicionado: 'hvac',
    climatizacion: 'hvac',
    contratista_general: 'general_contractor',
    construccion: 'construction',
    recepcion: 'general'
};

// Normalizes a persona key against the noise patterns seen in interrupted
// speech / ASR transcripts: stray control & zero-width chars, mid-sentence
// digit-correction punctuation ("claims," / "claims?"), and internal
// whitespace from split/garbled audio segments ("cla ims").
// Codepoint ranges are checked numerically (not via literal regex escapes)
// to keep this source file byte-stable across editors/encodings.
function isNoiseCodepoint(cp) {
    if (cp <= 0x1F || cp === 0x7F) return true; // ASCII control chars
    if (cp >= 0x200B && cp <= 0x200F) return true; // zero-width space/joiners
    if (cp === 0xFEFF) return true; // BOM
    return false;
}

function normalizeKey(personaKey) {
    if (typeof personaKey !== 'string') return '';
    let key = personaKey.normalize('NFKC');
    key = Array.from(key).filter((ch) => !isNoiseCodepoint(ch.codePointAt(0))).join('');
    key = key.toLowerCase().trim();
    key = key.replace(/\s+/g, '_');
    key = key.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    return key;
}

function stripDiacritics(key) {
    return Array.from(key.normalize('NFD'))
        .filter((ch) => {
            const cp = ch.codePointAt(0);
            return !(cp >= 0x0300 && cp <= 0x036F); // combining diacritical marks
        })
        .join('');
}

// Resolves a raw (possibly noisy / code-switched) caller utterance to a
// canonical registry key, or '' if no mapping exists.
function resolveKey(personaKey) {
    const norm = normalizeKey(personaKey);
    if (!norm) return '';
    if (Object.prototype.hasOwnProperty.call(PERSONA_PATHS, norm)) return norm;
    const ascii = stripDiacritics(norm);
    if (Object.prototype.hasOwnProperty.call(LOCALE_ALIASES, ascii)) return LOCALE_ALIASES[ascii];
    if (Object.prototype.hasOwnProperty.call(LOCALE_ALIASES, norm)) return LOCALE_ALIASES[norm];
    return '';
}

function isRegistered(personaKey) {
    if (!personaKey || typeof personaKey !== 'string') return false;
    const resolved = resolveKey(personaKey);
    return resolved !== '' && Object.prototype.hasOwnProperty.call(PERSONA_PATHS, resolved);
}

function loadPersona(personaKey) {
    if (!personaKey || typeof personaKey !== 'string') {
        throw new UnknownPersonaError(String(personaKey));
    }
    const key = resolveKey(personaKey);

    if (!key || !isRegistered(key)) {
        throw new UnknownPersonaError(personaKey);
    }

    let filePath = PERSONA_PATHS[key];
    if (!fs.existsSync(filePath)) {
        const baseName = path.basename(filePath);
        const FALLBACK_PROMPT_DIRS = [
            path.join(__dirname, 'prompts'),
            path.resolve(__dirname, '../prompts'),
            path.join(DHV_ROOT, 'Series_C', '01_Strategy_Docs', 'Specs_And_Briefs'),
            path.join(DHV_ROOT, 'Series_C', '01_Strategy_Docs'),
            path.join(DHV_ROOT, 'Agents', 'Voice_Infrastructure'),
            path.resolve(__dirname, '../../01_Strategy_Docs/Specs_And_Briefs'),
            path.resolve(__dirname, '../../01_Strategy_Docs'),
            path.resolve(__dirname, '../../../Agents/Voice_Infrastructure')
        ];
        for (const candDir of FALLBACK_PROMPT_DIRS) {
            const cand = path.join(candDir, baseName);
            if (fs.existsSync(cand)) {
                filePath = cand;
                break;
            }
        }
    }
    if (!fs.existsSync(filePath)) {
        throw new Error(`Persona prompt file missing for [${key}] at: ${filePath}`);
    }

    const rawPrompt = fs.readFileSync(filePath, 'utf8');
    return rawPrompt + WEBCHAT_SUFFIX;
}

module.exports = {
    loadPersona,
    isRegistered,
    resolveKey,
    normalizeKey,
    UnknownPersonaError,
    PERSONA_PATHS,
    REGISTRY_DATA,
    LOCALE_ALIASES
};
