/**
 * Pure TwiML string builders with strict XML escaping.
 * Zero external dependencies or module imports.
 */

function escapeXml(unsafe) {
  if (unsafe === null || unsafe === undefined) return '';
  return String(unsafe).replace(/[<>&"']/g, (c) => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '"': return '&quot;';
      case "'": return '&apos;';
      default: return c;
    }
  });
}

function connectStream(options = {}) {
  const {
    url,
    parameters,
    name,
    track,
    statusCallback,
    statusCallbackMethod
  } = options;

  const attrs = [];
  if (url) attrs.push(`url="${escapeXml(url)}"`);
  if (name) attrs.push(`name="${escapeXml(name)}"`);
  if (track) attrs.push(`track="${escapeXml(track)}"`);
  if (statusCallback) attrs.push(`statusCallback="${escapeXml(statusCallback)}"`);
  if (statusCallbackMethod) attrs.push(`statusCallbackMethod="${escapeXml(statusCallbackMethod)}"`);

  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';

  let paramTags = '';
  if (Array.isArray(parameters)) {
    paramTags = parameters
      .map((p) => `<Parameter name="${escapeXml(p.name)}" value="${escapeXml(p.value)}"/>`)
      .join('');
  } else if (parameters && typeof parameters === 'object') {
    paramTags = Object.entries(parameters)
      .map(([k, v]) => `<Parameter name="${escapeXml(k)}" value="${escapeXml(v)}"/>`)
      .join('');
  }

  if (paramTags.length > 0) {
    return `<Connect><Stream${attrStr}>${paramTags}</Stream></Connect>`;
  }
  return `<Connect><Stream${attrStr}/></Connect>`;
}

function say(text, options = {}) {
  const { voice, language, loop } = options;
  const attrs = [];
  if (voice) attrs.push(`voice="${escapeXml(voice)}"`);
  if (language) attrs.push(`language="${escapeXml(language)}"`);
  if (loop !== undefined && loop !== null) attrs.push(`loop="${escapeXml(loop)}"`);
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  return `<Say${attrStr}>${escapeXml(text)}</Say>`;
}

function dial(options = {}, ...children) {
  let opts = {};
  let number = null;

  if (typeof options === 'string' || typeof options === 'number') {
    number = String(options);
  } else if (options && typeof options === 'object') {
    opts = options;
    number = opts.number !== undefined && opts.number !== null ? String(opts.number) : null;
  }

  const { callerId, timeout, action, method, record } = opts;
  const attrs = [];
  if (callerId) attrs.push(`callerId="${escapeXml(callerId)}"`);
  if (timeout !== undefined && timeout !== null) attrs.push(`timeout="${escapeXml(timeout)}"`);
  if (action) attrs.push(`action="${escapeXml(action)}"`);
  if (method) attrs.push(`method="${escapeXml(method)}"`);
  if (record) attrs.push(`record="${escapeXml(record)}"`);
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';

  const childContent = [
    number ? escapeXml(number) : '',
    ...children.flat().filter(Boolean)
  ].join('');

  return `<Dial${attrStr}>${childContent}</Dial>`;
}

function conference(targetOrOptions = {}, maybeOptions = {}) {
  let opts = {};
  let name = '';

  if (typeof targetOrOptions === 'string') {
    name = targetOrOptions;
    opts = maybeOptions || {};
  } else if (targetOrOptions && typeof targetOrOptions === 'object') {
    opts = targetOrOptions;
    name = opts.name !== undefined && opts.name !== null ? String(opts.name) : '';
  }

  const {
    startOnEnter,
    startConferenceOnEnter,
    endOnExit,
    endConferenceOnExit,
    beep = false,
    statusCallback,
    statusCallbackEvent,
    statusCallbackMethod,
    waitUrl,
    waitMethod,
    record,
    muted
  } = opts;

  const actualStart = startConferenceOnEnter !== undefined ? startConferenceOnEnter : startOnEnter;
  const actualEnd = endConferenceOnExit !== undefined ? endConferenceOnExit : endOnExit;

  const attrs = [];
  if (actualStart !== undefined && actualStart !== null) {
    attrs.push(`startConferenceOnEnter="${escapeXml(actualStart)}"`);
  }
  if (actualEnd !== undefined && actualEnd !== null) {
    attrs.push(`endConferenceOnExit="${escapeXml(actualEnd)}"`);
  }
  if (beep !== undefined && beep !== null) {
    attrs.push(`beep="${escapeXml(beep)}"`);
  }
  if (statusCallback) {
    attrs.push(`statusCallback="${escapeXml(statusCallback)}"`);
  }
  if (statusCallbackEvent) {
    attrs.push(`statusCallbackEvent="${escapeXml(statusCallbackEvent)}"`);
  }
  if (statusCallbackMethod) {
    attrs.push(`statusCallbackMethod="${escapeXml(statusCallbackMethod)}"`);
  }
  if (waitUrl) {
    attrs.push(`waitUrl="${escapeXml(waitUrl)}"`);
  }
  if (waitMethod) {
    attrs.push(`waitMethod="${escapeXml(waitMethod)}"`);
  }
  if (record) {
    attrs.push(`record="${escapeXml(record)}"`);
  }
  if (muted !== undefined && muted !== null) {
    attrs.push(`muted="${escapeXml(muted)}"`);
  }

  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  return `<Conference${attrStr}>${escapeXml(name)}</Conference>`;
}

function hangup() {
  return '<Hangup/>';
}

function response(...verbs) {
  const content = verbs.flat().filter(v => v !== undefined && v !== null).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${content}</Response>`;
}

module.exports = {
  escapeXml,
  connectStream,
  say,
  dial,
  conference,
  hangup,
  response
};
