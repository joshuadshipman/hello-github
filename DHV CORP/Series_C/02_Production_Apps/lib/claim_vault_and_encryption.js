'use strict';
/**
 * claim_vault_and_encryption.js — GL-UAT-04
 * =============================================================================
 * Claim Data Encryption (AES-256-GCM at rest + TLS 1.2+ in-transit policy)
 * and Carrier Secure-Vault Hand-off using AcordXmlBuilder + TpaWebhookDispatcher
 * from enterprise_carrier_gateway.js.
 * Zero external dependencies.
 */
const crypto = require('crypto');
const http = require('http');
const https = require('https');
const path = require('path');

const gateway = require(path.resolve(__dirname, 'enterprise_carrier_gateway.js'));

const CIPHER_ALG = 'aes-256-gcm';

function assertKeyBuffer(keyBuf) {
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new Error('ERR_INVALID_AES256_KEY: must be a 32-byte Buffer');
  }
}

/**
 * Encrypts a claim payload at rest using AES-256-GCM with random 96-bit IV and AAD.
 */
function encryptClaimAtRest(claimPayload, keyBuf, aad = 'dhv-claim-vault-v1') {
  assertKeyBuffer(keyBuf);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(CIPHER_ALG, keyBuf, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const plaintext = Buffer.from(JSON.stringify(claimPayload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    alg: CIPHER_ALG,
    aad,
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    ciphertextB64: ciphertext.toString('base64'),
    encryptedAt: new Date().toISOString()
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM claim envelope; throws on any bit tamper.
 */
function decryptClaimAtRest(envelope, keyBuf) {
  assertKeyBuffer(keyBuf);
  if (!envelope || envelope.alg !== CIPHER_ALG) {
    throw new Error('ERR_UNSUPPORTED_CIPHER_ENVELOPE');
  }
  const iv = Buffer.from(envelope.ivB64, 'base64');
  const authTag = Buffer.from(envelope.authTagB64, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertextB64, 'base64');
  const decipher = crypto.createDecipheriv(CIPHER_ALG, keyBuf, iv);
  decipher.setAAD(Buffer.from(envelope.aad || 'dhv-claim-vault-v1', 'utf8'));
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

/**
 * Enforces HTTPS/TLS in transit for all external carrier vault URLs.
 * Allows http:// ONLY for explicit loopback test harness (127.0.0.1 / localhost).
 */
function assertInTransitSecurity(vaultUrl, opts = {}) {
  const parsed = new URL(vaultUrl);
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol === 'https:') {
    return { ok: true, protocol: 'https:', tlsEnforced: true, minTlsVersion: 'TLSv1.2' };
  }
  if (parsed.protocol === 'http:' && isLoopback && opts.allowLoopbackTest === true) {
    return { ok: true, protocol: 'http:', tlsEnforced: false, loopbackTestMode: true };
  }
  throw new Error(`ERR_INSECURE_VAULT_TRANSPORT: non-HTTPS vault URL rejected (${parsed.protocol}//${parsed.host})`);
}

/**
 * Packages ACORD 148 XML + AES-256-GCM encrypted payload + HMAC-SHA256 webhook signature
 * and dispatches it to the carrier secure vault endpoint.
 */
function sendToCarrierSecureVault({ vaultUrl, sessionData, encryptionKey, hmacSecret, allowLoopbackTest = false }) {
  const transportCheck = assertInTransitSecurity(vaultUrl, { allowLoopbackTest });
  const acordXml = gateway.AcordXmlBuilder.buildAcord148Xml(sessionData);
  const encryptedEnvelope = encryptClaimAtRest({
    claimRef: sessionData.claimRef,
    acordXml,
    fnolData: sessionData.fnolData || {}
  }, encryptionKey);

  const wirePayload = JSON.stringify({
    event: 'claim.vault_handoff',
    claimRef: sessionData.claimRef,
    record_type: 'Preliminary',
    encryptedEnvelope
  });
  const sig = gateway.TpaWebhookDispatcher.signPayload(wirePayload, hmacSecret);
  const parsed = new URL(vaultUrl);
  const client = parsed.protocol === 'https:' ? https : http;

  return new Promise((resolve, reject) => {
    const req = client.request({
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'POST',
      minVersion: parsed.protocol === 'https:' ? 'TLSv1.2' : undefined,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(wirePayload),
        'X-DHV-Signature': sig.header,
        'X-DHV-Encryption': CIPHER_ALG
      }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c.toString(); });
      res.on('end', () => {
        let parsedBody = null;
        try { parsedBody = JSON.parse(body); } catch { parsedBody = body; }
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          transportCheck,
          signatureHeader: sig.header,
          response: parsedBody
        });
      });
    });
    req.setTimeout(5000, () => req.destroy(new Error('ERR_VAULT_TIMEOUT')));
    req.on('error', reject);
    req.write(wirePayload);
    req.end();
  });
}

module.exports = {
  CIPHER_ALG,
  encryptClaimAtRest,
  decryptClaimAtRest,
  assertInTransitSecurity,
  sendToCarrierSecureVault
};
