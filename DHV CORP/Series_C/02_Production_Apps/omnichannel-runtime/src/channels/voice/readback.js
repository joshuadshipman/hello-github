'use strict';

const SPANISH_DIGITS = Object.freeze({
  '0': 'cero',
  '1': 'uno',
  '2': 'dos',
  '3': 'tres',
  '4': 'cuatro',
  '5': 'cinco',
  '6': 'seis',
  '7': 'siete',
  '8': 'ocho',
  '9': 'nueve'
});

const ENGLISH_DIGITS = Object.freeze({
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine'
});

const SPANISH_MONTHS = Object.freeze([
  '', 'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
]);

const ENGLISH_MONTHS = Object.freeze([
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]);

const FIELD_LABELS = Object.freeze({
  callback_phone: { en: 'your phone number', es: 'su número de teléfono' },
  phone: { en: 'your phone number', es: 'su número de teléfono' },
  caller_phone: { en: 'your phone number', es: 'su número de teléfono' },
  policy_number: { en: 'your policy number', es: 'su número de póliza' },
  policy: { en: 'your policy number', es: 'su número de póliza' },
  date_of_loss: { en: 'the date of the incident', es: 'la fecha del incidente' },
  incident_date: { en: 'the date of the incident', es: 'la fecha del incidente' },
  date: { en: 'the date', es: 'la fecha' },
  address: { en: 'the address', es: 'la dirección' },
  loss_location: { en: 'the location of the incident', es: 'la dirección del incidente' }
});

function isSpanishLocale(locale) {
  if (!locale || typeof locale !== 'string') return false;
  return locale.toLowerCase().startsWith('es');
}

function inferFieldType(fieldName) {
  if (/phone/i.test(fieldName)) return 'phone';
  if (/policy/i.test(fieldName)) return 'policy_number';
  if (/date/i.test(fieldName)) return 'date';
  if (/address|location/i.test(fieldName)) return 'address';
  return 'text';
}

/**
 * Formats a critical field value into a spoken text representation.
 *
 * @param {string} type - 'phone' | 'policy_number' | 'date' | 'address'
 * @param {string|number} value - The raw value to format
 * @param {string} [locale='en'] - 'en' | 'es' | etc.
 * @returns {string} Spoken string
 */
function formatReadback(type, value, locale = 'en') {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  if (str.length === 0) return '';

  const isEs = isSpanishLocale(locale);
  const digitMap = isEs ? SPANISH_DIGITS : ENGLISH_DIGITS;

  switch (type) {
    case 'phone': {
      let digits = str.replace(/\D/g, '');
      if (digits.length === 11 && digits.startsWith('1')) {
        digits = digits.slice(1);
      }

      let groups;
      if (digits.length === 10) {
        groups = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 10)];
      } else if (digits.length === 7) {
        groups = [digits.slice(0, 3), digits.slice(3, 7)];
      } else {
        groups = digits.match(/.{1,3}/g) || [digits];
      }

      return groups
        .map((grp) => grp.split('').map((d) => digitMap[d] || d).join(' '))
        .join(', ');
    }

    case 'policy_number': {
      const cleaned = str.replace(/[\s\-_]/g, '');
      return cleaned
        .split('')
        .map((c) => {
          if (/[0-9]/.test(c)) {
            return digitMap[c] || c;
          }
          return c.toUpperCase();
        })
        .join(' ');
    }

    case 'date': {
      const isoMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      const usMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);

      let year;
      let month;
      let day;
      if (isoMatch) {
        year = isoMatch[1];
        month = parseInt(isoMatch[2], 10);
        day = parseInt(isoMatch[3], 10);
      } else if (usMatch) {
        month = parseInt(usMatch[1], 10);
        day = parseInt(usMatch[2], 10);
        year = usMatch[3];
      }

      if (year && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        if (isEs) {
          return `${day} de ${SPANISH_MONTHS[month]} de ${year}`;
        }
        return `${ENGLISH_MONTHS[month]} ${day}, ${year}`;
      }
      return str;
    }

    case 'address': {
      return str;
    }

    default:
      return str;
  }
}

/**
 * Checks whether a critical-field value is plausible enough to hand off
 * downstream (SMS link send, ACORD/dispatch ticket, Stripe-Gumroad
 * fulfillment). This exists because a caller can say "yes" to a readback
 * of a value that STT garbled (e.g. a 4-digit phone number); without this
 * gate that bad value would be confirmed and propagate into the next
 * journey step within the <5s handoff window.
 *
 * @param {string} type - 'phone' | 'policy_number' | 'date' | 'address' | 'text'
 * @param {string|number} value - The raw value to check
 * @returns {boolean}
 */
function isPlausibleValue(type, value) {
  if (value === null || value === undefined) return false;
  const str = String(value).trim();
  if (str.length === 0) return false;

  switch (type) {
    case 'phone': {
      let digits = str.replace(/\D/g, '');
      if (digits.length === 11 && digits.startsWith('1')) {
        digits = digits.slice(1);
      }
      return digits.length === 10;
    }

    case 'policy_number': {
      const cleaned = str.replace(/[\s\-_]/g, '');
      return cleaned.length >= 4;
    }

    case 'date': {
      const isoMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
      const usMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      let month;
      let day;
      if (isoMatch) {
        month = parseInt(isoMatch[2], 10);
        day = parseInt(isoMatch[3], 10);
      } else if (usMatch) {
        month = parseInt(usMatch[1], 10);
        day = parseInt(usMatch[2], 10);
      } else {
        return false;
      }
      return month >= 1 && month <= 12 && day >= 1 && day <= 31;
    }

    case 'address': {
      return str.length >= 3;
    }

    default:
      return true;
  }
}

/**
 * Builds a natural confirmation prompt in English or Spanish.
 *
 * Example:
 * buildConfirmationPrompt({field: 'callback_phone', type: 'phone'}, '+15550100123', 'es')
 * => "Tengo su número de teléfono como cinco cinco cinco, cero uno cero, cero uno dos tres. ¿Es correcto?"
 *
 * @param {Object|string} fieldDef - Field definition or field name
 * @param {string|number} value - Raw field value
 * @param {string} [locale='en'] - 'en' | 'es'
 * @returns {string} Confirmation prompt
 */
function buildConfirmationPrompt(fieldDef, value, locale = 'en') {
  const isEs = isSpanishLocale(locale);

  let fieldName = 'value';
  let fieldType = 'text';

  if (typeof fieldDef === 'string') {
    fieldName = fieldDef;
    fieldType = inferFieldType(fieldName);
  } else if (fieldDef && typeof fieldDef === 'object') {
    fieldName = fieldDef.field || fieldDef.name || 'value';
    fieldType = fieldDef.type || inferFieldType(fieldName);
  }

  const formatted = formatReadback(fieldType, value, locale);
  const labelObj = FIELD_LABELS[fieldName.toLowerCase()] || FIELD_LABELS[fieldType.toLowerCase()];

  if (isEs) {
    const label = labelObj ? labelObj.es : `su ${fieldName.replace(/_/g, ' ')}`;
    return `Tengo ${label} como ${formatted}. ¿Es correcto?`;
  }

  const label = labelObj ? labelObj.en : `your ${fieldName.replace(/_/g, ' ')}`;
  return `I have ${label} as ${formatted}. Is that correct?`;
}

const EN_NO_PHRASES = Object.freeze([
  'that is not right',
  'thats not right',
  'that is not correct',
  'thats not correct',
  'not right',
  'not correct',
  'not true',
  'that is wrong',
  'thats wrong',
  'it is not',
  'no it is not',
  'no its not',
  'no',
  'nope',
  'nah',
  'negative',
  'incorrect',
  'wrong'
]);

const EN_YES_PHRASES = Object.freeze([
  'that is correct',
  'thats correct',
  'that is right',
  'thats right',
  'it is correct',
  'it is right',
  'sounds good',
  'yes it is',
  'yeah it is',
  'yes',
  'yeah',
  'yep',
  'yup',
  'correct',
  'right',
  'sure',
  'affirmative',
  'exactly',
  'perfect',
  'confirmed'
]);

const ES_NO_PHRASES = Object.freeze([
  'no es correcto',
  'no esta bien',
  'no está bien',
  'no es asi',
  'no es así',
  'no es ese',
  'no es',
  'para nada',
  'esta mal',
  'está mal',
  'no',
  'incorrecto',
  'negativo',
  'falso',
  'equivocado'
]);

const ES_YES_PHRASES = Object.freeze([
  'si es correcto',
  'sí es correcto',
  'es correcto',
  'asi es',
  'así es',
  'esta bien',
  'está bien',
  'de acuerdo',
  'por supuesto',
  'claro que si',
  'claro que sí',
  'si',
  'sí',
  'correcto',
  'exacto',
  'afirmativo',
  'seguro',
  'claro',
  'confirmado'
]);

const EN_UNCLEAR_PHRASES = Object.freeze([
  'not sure',
  'not really sure',
  'dont know',
  'do not know',
  'maybe',
  'unclear',
  'repeat',
  'pardon'
]);

const ES_UNCLEAR_PHRASES = Object.freeze([
  'no estoy seguro',
  'no se',
  'no sé',
  'tal vez',
  'quiza',
  'quizá',
  'repita',
  'perdon',
  'perdón'
]);

function normalizeText(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[¿?¡!.,;:"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesPhrase(norm, phrase) {
  if (phrase.includes(' ')) {
    return (
      norm === phrase ||
      norm.startsWith(`${phrase} `) ||
      norm.endsWith(` ${phrase}`) ||
      norm.includes(` ${phrase} `)
    );
  }
  return (
    norm === phrase ||
    norm.startsWith(`${phrase} `) ||
    (norm.endsWith(` ${phrase}`) && !norm.endsWith(` not ${phrase}`) && !norm.endsWith(` no ${phrase}`))
  );
}

/**
 * Interprets a caller confirmation response as YES, NO, or UNCLEAR.
 *
 * @param {string} text - Caller's spoken utterance or transcript
 * @param {string} [locale='en'] - 'en' | 'es'
 * @returns {'YES'|'NO'|'UNCLEAR'}
 */
function interpretConfirmation(text, locale = 'en') {
  const norm = normalizeText(text);
  if (!norm) return 'UNCLEAR';

  const isEs = isSpanishLocale(locale);

  if (isEs) {
    for (const phrase of ES_UNCLEAR_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'UNCLEAR';
      }
    }
    for (const phrase of ES_NO_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'NO';
      }
    }
    for (const phrase of ES_YES_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'YES';
      }
    }
  } else {
    for (const phrase of EN_UNCLEAR_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'UNCLEAR';
      }
    }
    for (const phrase of EN_NO_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'NO';
      }
    }
    for (const phrase of EN_YES_PHRASES) {
      if (matchesPhrase(norm, phrase)) {
        return 'YES';
      }
    }
  }

  // Cross-lingual exact fallback
  if (norm === 'yes' || norm === 'si' || norm === 'sí' || norm === 'correct' || norm === 'correcto') {
    return 'YES';
  }
  if (norm === 'no' || norm === 'nope' || norm === 'incorrect' || norm === 'incorrecto') {
    return 'NO';
  }

  return 'UNCLEAR';
}

/**
 * Applies a confirmation outcome to state handlers.
 * Calls confirmField only on YES.
 * Calls recollectedField (or reCollectField) on NO.
 *
 * If `value`/`type` (or a `field` name from which type can be inferred) are
 * supplied, a YES answer is only treated as confirmed when the underlying
 * value is plausible (see isPlausibleValue). This is the seam that protects
 * the downstream <5s SMS link handoff and preliminary ACORD/dispatch/
 * Stripe-Gumroad fulfillment steps from being fed a value the caller never
 * actually had a chance to correct because STT garbled it before readback.
 * An implausible YES is downgraded to UNCLEAR and routed to recollection
 * instead of confirmation.
 *
 * @param {Object} options
 * @param {string} options.field - Field name being confirmed
 * @param {string} [options.answer] - Raw text or 'YES'/'NO'/'UNCLEAR'
 * @param {string} [options.text] - Alternative raw text
 * @param {string|number} [options.value] - Raw field value under confirmation
 * @param {string} [options.type] - Explicit field type override
 * @param {Function} [options.confirmField] - Invoked on YES
 * @param {Function} [options.recollectedField] - Invoked on NO
 * @param {Function} [options.reCollectField] - Alias for recollectedField
 * @param {string} [options.locale='en'] - 'en' | 'es'
 * @returns {{ resolution: 'YES'|'NO'|'UNCLEAR', confirmed: boolean }}
 */
function applyConfirmation({
  field,
  answer,
  text,
  value,
  type,
  confirmField,
  recollectedField,
  reCollectField,
  locale = 'en'
} = {}) {
  const raw = answer !== undefined ? answer : text;
  let resolution;

  if (raw === 'YES' || raw === 'NO' || raw === 'UNCLEAR') {
    resolution = raw;
  } else {
    resolution = interpretConfirmation(raw, locale);
  }

  if (resolution === 'YES' && value !== undefined) {
    const fieldType = type || (field ? inferFieldType(field) : 'text');
    if (!isPlausibleValue(fieldType, value)) {
      resolution = 'UNCLEAR';
    }
  }

  if (resolution === 'YES') {
    if (typeof confirmField === 'function') {
      confirmField(field);
    }
    return { resolution, confirmed: true };
  }

  if (resolution === 'NO') {
    const fn = recollectedField || reCollectField;
    if (typeof fn === 'function') {
      fn(field);
    }
    return { resolution, confirmed: false };
  }

  return { resolution, confirmed: false };
}

module.exports = {
  formatReadback,
  buildConfirmationPrompt,
  interpretConfirmation,
  applyConfirmation,
  isPlausibleValue,
  SPANISH_DIGITS,
  ENGLISH_DIGITS
};
