# Auto Claims & Trade Specialists — Twilio Voice Webhook Container (Hardened P1-12)
# ==================================================================================
# Production-grade containerized intake & dispatch handler.

FROM node:22-alpine

ARG GIT_SHA=unknown
ARG SERVICE_REVISION=local-build
ENV NODE_ENV=production
ENV PORT=8080
ENV GIT_SHA=$GIT_SHA
ENV SERVICE_REVISION=$SERVICE_REVISION

WORKDIR /app

# Dependencies first (layer cache) — fail build if package install fails
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

# Copy application code (owned by root, read-only for runtime user `node`)
COPY --chown=root:node . .

# Real boot module-load smoke test (fails build if any required module or shim is missing)
RUN node -c voice_webhook_server.js \
 && node -e "['./stripe_rosca_webhook_handler','./ivr_consent_and_diversion_verifier','./twilio_voice_webhook_guard','./sms_inbound_engine','./plumbing_intake_engine','./fsm_plumbing_dispatch_adapter','./carrier_webhook_dispatcher','./claims_intake_engine','./axirate_scoring_rubrics_v4','./specialist_engines','./trade_parity_guards','./call_log_writer'].forEach(m => { const mod = require(m); if (!mod || Object.keys(mod).length === 0) throw new Error('Empty/broken module: ' + m); }); console.log('BOOT_MODULE_SMOKE_PASS');"

# Read-only code under /app; only explicit runtime data/log dirs are writable by `node`
RUN chmod -R go-w /app \
 && mkdir -p /app/call_records/mirofish /app/outreach_queue /app/data /tmp/data /tmp/call_records \
 && chown -R node:node /app/call_records /app/outreach_queue /app/data /tmp/data /tmp/call_records

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "voice_webhook_server.js"]
