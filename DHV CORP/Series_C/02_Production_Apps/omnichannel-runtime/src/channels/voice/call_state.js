'use strict';

const { OmniError, ERROR_CODES } = require('../../contracts/errors');
const { DISCLOSURE_SENTENCES } = require('./disclosure');

/**
 * Normalizes arguments for methods that accept (tenantId, callSid) or (options).
 *
 * @param {string|Object} arg1
 * @param {string} [arg2]
 * @returns {{ tenantId: string, callSid: string }}
 */
function normalizeCallArgs(arg1, arg2) {
  if (typeof arg1 === 'string' && typeof arg2 === 'string') {
    return { tenantId: arg1, callSid: arg2 };
  }
  if (typeof arg1 === 'string' && arg2 === undefined) {
    return { tenantId: 'default', callSid: arg1 };
  }
  if (arg1 && typeof arg1 === 'object') {
    return {
      tenantId: arg1.tenantId || arg1.tenant_id || 'default',
      callSid: arg1.callSid || arg1.call_sid || arg1.provider_session_ref || arg1.sessionId || arg1.session_id || arg1.id
    };
  }
  return { tenantId: 'default', callSid: null };
}

/**
 * Creates a Call State Manager backed exclusively by repository persistence (zero in-memory Map).
 *
 * @param {Object} [deps={}]
 * @param {Object} [deps.repos] - Repositories map containing channel_sessions
 * @param {Object} [deps.sessionRepo] - Direct channel_sessions repository instance
 * @param {Object} [deps.clock] - Clock instance
 * @param {Object} [deps.prompts] - Dictionary of prompt keys to prompt strings/functions
 * @param {Function} [deps.promptResolver] - Custom (key, locale) => string prompt resolver
 * @returns {Function} Callable instance with state methods
 */
function createCallState(deps = {}) {
  const sessionRepo = deps.sessionRepo || deps.repos?.channel_sessions || null;
  if (!sessionRepo || typeof sessionRepo.put !== 'function' || typeof sessionRepo.query !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createCallState requires a valid channel_sessions repository with put() and query()'
    );
  }

  const clock = deps.clock || null;
  const promptDict = deps.prompts || {};
  const customResolver = deps.promptResolver || null;

  function getNowIso() {
    if (clock && typeof clock.iso === 'function') return clock.iso();
    if (clock && typeof clock.now === 'function') return clock.now().toISOString();
    return new Date().toISOString();
  }

  function resolvePromptText(promptKey, locale = 'en') {
    if (!promptKey) return '';
    if (typeof customResolver === 'function') {
      const res = customResolver(promptKey, locale);
      if (res) return res;
    }
    const val = promptDict[promptKey];
    if (typeof val === 'function') return val(locale);
    if (typeof val === 'string') return val;
    return promptKey;
  }

  async function findActiveSession(tenantId, callSid) {
    if (!callSid) return null;

    // 1. Query by provider_session_ref: callSid
    const byRef = await sessionRepo.query(tenantId, {
      where: { provider_session_ref: callSid, status: 'ACTIVE' }
    });
    if (Array.isArray(byRef) && byRef.length > 0) {
      return byRef[0];
    }

    // 2. Query by session_id: callSid and ses_callSid
    let byId = await sessionRepo.get(tenantId, callSid);
    if (!byId && !callSid.startsWith('ses_')) {
      byId = await sessionRepo.get(tenantId, `ses_${callSid}`);
    }
    if (byId && byId.status === 'ACTIVE') {
      return byId;
    }

    // 3. Scan active sessions in tenant
    const allActive = await sessionRepo.query(tenantId, {
      where: { status: 'ACTIVE' }
    });
    if (Array.isArray(allActive) && allActive.length > 0) {
      const matched = allActive.find(
        (s) =>
          s.provider_session_ref === callSid ||
          s.session_id === callSid ||
          s.session_id === `ses_${callSid}` ||
          s.metadata?.call_sid === callSid ||
          s.metadata?.snapshot?.call_sid === callSid
      );
      if (matched) return matched;
    }

    return null;
  }

  /**
   * Snapshots turn state into channel_sessions metadata.
   */
  async function snapshotTurn(params = {}) {
    const tenantId = params.tenantId || params.tenant_id || 'default';
    const callSid = params.callSid || params.call_sid || params.provider_session_ref;
    if (!callSid) {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'callSid is required for snapshotTurn');
    }

    const defaultSessionId = callSid.startsWith('ses_') ? callSid : `ses_${callSid}`;
    const activeSession = await findActiveSession(tenantId, callSid);
    const session = activeSession || {
      session_id: params.sessionId || params.session_id || defaultSessionId,
      tenant_id: tenantId,
      conversation_id: params.conversationId || params.conversation_id || `conv_${callSid}`,
      provider_session_ref: callSid,
      channel: 'VOICE',
      status: 'ACTIVE',
      metadata: {}
    };

    const conversationId = params.conversationId || params.conversation_id || session.conversation_id;
    const priorTurn = session.metadata?.turn_id !== undefined ? session.metadata.turn_id : (session.metadata?.snapshot?.turn_id || 0);
    const turnId = params.turnId !== undefined ? params.turnId : (params.turn_id !== undefined ? params.turn_id : (priorTurn + 1));
    const lastPromptKey = params.lastPromptKey || params.last_prompt_key || params.promptKey || params.prompt_key || session.metadata?.last_prompt_key || null;
    const lastPromptText = params.lastPromptText || params.last_prompt_text || params.promptText || params.text || session.metadata?.last_prompt_text || (lastPromptKey ? resolvePromptText(lastPromptKey) : null);
    const updatedAt = getNowIso();

    const snapshot = {
      call_sid: callSid,
      conversation_id: conversationId,
      turn_id: turnId,
      last_prompt_key: lastPromptKey,
      updated_at: updatedAt
    };

    session.conversation_id = conversationId;
    session.metadata = Object.assign({}, session.metadata, {
      call_sid: callSid,
      conversation_id: conversationId,
      turn_id: turnId,
      last_prompt_key: lastPromptKey,
      last_prompt_text: lastPromptText,
      updated_at: updatedAt,
      snapshot: snapshot
    });

    await sessionRepo.put(tenantId, session);
    return snapshot;
  }

  /**
   * Inspects a call and returns 'RESUME' if an active session with snapshot exists, or 'NEW'.
   */
  async function inspectCall(arg1, arg2) {
    const { tenantId, callSid } = normalizeCallArgs(arg1, arg2);
    if (!callSid) return 'NEW';

    const session = await findActiveSession(tenantId, callSid);
    if (session && session.status === 'ACTIVE') {
      const hasSnapshot = Boolean(
        session.metadata?.snapshot ||
        session.metadata?.last_prompt_key ||
        session.metadata?.turn_id !== undefined
      );
      if (hasSnapshot) {
        return 'RESUME';
      }
    }
    return 'NEW';
  }

  /**
   * Retrieves full snapshot details for an active call.
   */
  async function getResumeState(arg1, arg2) {
    const { tenantId, callSid } = normalizeCallArgs(arg1, arg2);
    if (!callSid) return null;

    const session = await findActiveSession(tenantId, callSid);
    if (!session || session.status !== 'ACTIVE') return null;

    const snapshot = session.metadata?.snapshot || {
      call_sid: session.metadata?.call_sid || callSid,
      conversation_id: session.metadata?.conversation_id || session.conversation_id,
      turn_id: session.metadata?.turn_id || 0,
      last_prompt_key: session.metadata?.last_prompt_key || null,
      updated_at: session.metadata?.updated_at || null
    };

    return {
      status: 'RESUME',
      action: 'RESUME',
      session,
      snapshot,
      call_sid: snapshot.call_sid,
      conversation_id: snapshot.conversation_id,
      turn_id: snapshot.turn_id,
      last_prompt_key: snapshot.last_prompt_key,
      last_prompt_text: session.metadata?.last_prompt_text || resolvePromptText(snapshot.last_prompt_key),
      updated_at: snapshot.updated_at
    };
  }

  /**
   * Starts or resumes a stream session.
   * On new stream start for a CallSid with an ACTIVE session:
   * resumes the conversation and re-asks the last question instead of greeting.
   */
  async function startSession(session, adapter = null) {
    if (!session || session.started || session.finalized) return;
    session.started = true;

    const tenantId = session.tenantId || 'default';
    const callSid = session.callSid;

    const resumeState = await getResumeState(tenantId, callSid);

    // 1. Mandatory disclosure is always spoken first
    const getDisc = adapter?.getDisclosure || (typeof session.getDisclosure === 'function' ? session.getDisclosure.bind(session) : null);
    const fallbackDict = session.locale?.startsWith('es') ? DISCLOSURE_SENTENCES.es : DISCLOSURE_SENTENCES.en;
    const disclosure = getDisc ? getDisc(session.locale, { recording: session.recording }) :
      (session.recording ? fallbackDict.recorded : fallbackDict.unrecorded);

    await session.speak(disclosure);

    // 2. If RESUME: re-ask last question instead of greeting!
    if (resumeState && resumeState.status === 'RESUME') {
      session.conversationId = resumeState.conversation_id;
      session.turnId = resumeState.turn_id;
      session.isResume = true;
      session.resumed = true;

      const questionText = resumeState.last_prompt_text ||
        resolvePromptText(resumeState.last_prompt_key, session.locale) ||
        resumeState.last_prompt_key;

      if (questionText && typeof questionText === 'string' && questionText.trim().length > 0) {
        await session.speak(questionText.trim());
      }
      return;
    }

    const defaultSessionId = callSid.startsWith('ses_') ? callSid : `ses_${callSid}`;
    const initialSession = {
      session_id: session.sessionId || defaultSessionId,
      tenant_id: tenantId,
      conversation_id: session.conversationId || `conv_${callSid}`,
      provider_session_ref: callSid,
      channel: 'VOICE',
      status: 'ACTIVE',
      metadata: {
        call_sid: callSid,
        conversation_id: session.conversationId || `conv_${callSid}`,
        turn_id: 0,
        last_prompt_key: null,
        updated_at: getNowIso()
      }
    };
    await sessionRepo.put(tenantId, initialSession);

    const greeting = session.greeting;
    if (greeting && typeof greeting === 'string' && greeting.trim().length > 0 && greeting !== disclosure) {
      await session.speak(greeting.trim());
    }
  }

  /**
   * Attaches or wraps a voice adapter so startSession and turn snapshots are automatic.
   */
  function wrapAdapter(adapter) {
    if (!adapter || typeof adapter !== 'object') {
      throw new OmniError(ERROR_CODES.VALIDATION_FAILED, 'adapter must be an object');
    }

    const wrapped = Object.assign({}, adapter, {
      startSession: async (session) => {
        return startSession(session, adapter);
      },
      snapshotTurn: async (params) => {
        return snapshotTurn(params);
      },
      callState: instance
    });

    return wrapped;
  }

  // The instance is callable as instance(tenantId, callSid) -> returns 'RESUME' | 'NEW'
  function instance(arg1, arg2) {
    return inspectCall(arg1, arg2);
  }

  // Bind all methods onto instance
  instance.snapshotTurn = snapshotTurn;
  instance.snapshot = snapshotTurn;
  instance.inspectCall = inspectCall;
  instance.checkResume = inspectCall;
  instance.getStreamAction = inspectCall;
  instance.getState = inspectCall;
  instance.getCallState = inspectCall;
  instance.resolveAction = inspectCall;
  instance.resolve = inspectCall;
  instance.getResumeState = getResumeState;
  instance.getSession = findActiveSession;
  instance.findActiveSession = findActiveSession;
  instance.startSession = startSession;
  instance.onStreamStart = async (arg1, arg2) => {
    if (arg1 && typeof arg1.speak === 'function') {
      return startSession(arg1, arg2);
    }
    return inspectCall(arg1, arg2);
  };
  instance.wrapAdapter = wrapAdapter;
  instance.resolvePromptText = resolvePromptText;

  return instance;
}

module.exports = {
  createCallState,
  normalizeCallArgs
};
