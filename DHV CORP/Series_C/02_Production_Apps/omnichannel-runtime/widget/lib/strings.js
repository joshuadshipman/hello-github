'use strict';

const STRINGS = {
  en: {
    widget_title: 'Support Chat',
    widget_subtitle: 'We typically reply in a few minutes',
    widget_open_button: 'Open chat',
    widget_close_button: 'Close chat',
    widget_minimize_button: 'Minimize chat',
    widget_restore_button: 'Restore chat',
    widget_send_button: 'Send message',
    widget_input_placeholder: 'Type your message',
    widget_input_label: 'Message',
    widget_attach_button: 'Attach a file',
    widget_attach_remove: 'Remove attachment',
    widget_attach_too_large: 'The selected file is too large',
    widget_attach_unsupported: 'This file type is not supported',
    widget_retry_button: 'Retry',
    widget_cancel_button: 'Cancel',
    widget_loading: 'Loading',
    widget_connecting: 'Connecting',
    widget_connected: 'Connected',
    widget_disconnected: 'Disconnected',
    widget_reconnecting: 'Reconnecting',
    widget_offline_notice: 'You are offline. Messages will be sent when you reconnect.',
    widget_empty_state: 'No messages yet. Start the conversation.',
    widget_error_generic: 'Something went wrong. Please try again.',
    widget_error_network: 'Network error. Please check your connection.',
    widget_error_timeout: 'The request timed out. Please try again.',
    widget_error_rate_limited: 'Too many messages. Please wait a moment.',
    widget_error_session_expired: 'Your session expired. Please reload the page.',
    widget_message_sent: 'Message sent',
    widget_message_failed: 'Message failed to send',
    widget_message_retry: 'Tap to retry',
    widget_agent_typing: 'Agent is typing',
    widget_agent_joined: 'An agent joined the chat',
    widget_agent_left: 'The agent left the chat',
    widget_you_label: 'You',
    widget_agent_label: 'Agent',
    widget_system_label: 'System',
    widget_timestamp_today: 'Today',
    widget_timestamp_yesterday: 'Yesterday',
    widget_locale_toggle_label: 'Language',
    widget_locale_en: 'English',
    widget_locale_es: 'Spanish',
    widget_privacy_notice: 'By chatting you agree to our privacy policy.',
    widget_privacy_link: 'Privacy policy',
    widget_unread_badge: 'Unread messages',
    widget_new_message_notification: 'New message from support',
    widget_end_chat_button: 'End chat',
    widget_end_chat_confirm: 'Are you sure you want to end this chat?',
    widget_end_chat_ended: 'This chat has ended',
    widget_start_new_chat: 'Start a new chat',
    widget_feedback_prompt: 'How was your experience?',
    widget_feedback_submit: 'Submit feedback',
    widget_feedback_thanks: 'Thank you for your feedback',
    widget_feedback_skip: 'Skip',
    widget_rating_label: 'Rating',
    widget_rating_star: 'star',
    widget_rating_stars: 'stars',
    widget_character_count: 'characters remaining',
    widget_character_limit_reached: 'Character limit reached',
    widget_copy_button: 'Copy',
    widget_copied: 'Copied',
    widget_download_transcript: 'Download transcript',
    widget_close_confirm: 'Close the chat window?',
    widget_yes: 'Yes',
    widget_no: 'No',
    widget_ok: 'OK',
    widget_dismiss: 'Dismiss',
    widget_help_button: 'Help',
    widget_help_title: 'Help',
    widget_help_body: 'Type your question below and an agent will assist you.',
    widget_aria_chat_region: 'Chat conversation',
    widget_aria_message_list: 'Message list',
    widget_aria_close: 'Close chat window',
    widget_aria_send: 'Send message',
    widget_aria_locale_toggle: 'Change language'
  },
  es: {
    widget_title: 'Chat de soporte',
    widget_subtitle: 'Normalmente respondemos en unos minutos',
    widget_open_button: 'Abrir chat',
    widget_close_button: 'Cerrar chat',
    widget_minimize_button: 'Minimizar chat',
    widget_restore_button: 'Restaurar chat',
    widget_send_button: 'Enviar mensaje',
    widget_input_placeholder: 'Escribe tu mensaje',
    widget_input_label: 'Mensaje',
    widget_attach_button: 'Adjuntar un archivo',
    widget_attach_remove: 'Quitar adjunto',
    widget_attach_too_large: 'El archivo seleccionado es demasiado grande',
    widget_attach_unsupported: 'Este tipo de archivo no es compatible',
    widget_retry_button: 'Reintentar',
    widget_cancel_button: 'Cancelar',
    widget_loading: 'Cargando',
    widget_connecting: 'Conectando',
    widget_connected: 'Conectado',
    widget_disconnected: 'Desconectado',
    widget_reconnecting: 'Reconectando',
    widget_offline_notice: 'Estás sin conexión. Los mensajes se enviarán cuando vuelvas a conectarte.',
    widget_empty_state: 'Aún no hay mensajes. Inicia la conversación.',
    widget_error_generic: 'Algo salió mal. Inténtalo de nuevo.',
    widget_error_network: 'Error de red. Comprueba tu conexión.',
    widget_error_timeout: 'La solicitud agotó el tiempo de espera. Inténtalo de nuevo.',
    widget_error_rate_limited: 'Demasiados mensajes. Espera un momento.',
    widget_error_session_expired: 'Tu sesión expiró. Vuelve a cargar la página.',
    widget_message_sent: 'Mensaje enviado',
    widget_message_failed: 'No se pudo enviar el mensaje',
    widget_message_retry: 'Toca para reintentar',
    widget_agent_typing: 'El agente está escribiendo',
    widget_agent_joined: 'Un agente se unió al chat',
    widget_agent_left: 'El agente salió del chat',
    widget_you_label: 'Tú',
    widget_agent_label: 'Agente',
    widget_system_label: 'Sistema',
    widget_timestamp_today: 'Hoy',
    widget_timestamp_yesterday: 'Ayer',
    widget_locale_toggle_label: 'Idioma',
    widget_locale_en: 'Inglés',
    widget_locale_es: 'Español',
    widget_privacy_notice: 'Al chatear aceptas nuestra política de privacidad.',
    widget_privacy_link: 'Política de privacidad',
    widget_unread_badge: 'Mensajes no leídos',
    widget_new_message_notification: 'Nuevo mensaje de soporte',
    widget_end_chat_button: 'Finalizar chat',
    widget_end_chat_confirm: '¿Seguro que quieres finalizar este chat?',
    widget_end_chat_ended: 'Este chat ha finalizado',
    widget_start_new_chat: 'Iniciar un chat nuevo',
    widget_feedback_prompt: '¿Cómo fue tu experiencia?',
    widget_feedback_submit: 'Enviar comentarios',
    widget_feedback_thanks: 'Gracias por tus comentarios',
    widget_feedback_skip: 'Omitir',
    widget_rating_label: 'Valoración',
    widget_rating_star: 'estrella',
    widget_rating_stars: 'estrellas',
    widget_character_count: 'caracteres restantes',
    widget_character_limit_reached: 'Se alcanzó el límite de caracteres',
    widget_copy_button: 'Copiar',
    widget_copied: 'Copiado',
    widget_download_transcript: 'Descargar transcripción',
    widget_close_confirm: '¿Cerrar la ventana de chat?',
    widget_yes: 'Sí',
    widget_no: 'No',
    widget_ok: 'Aceptar',
    widget_dismiss: 'Descartar',
    widget_help_button: 'Ayuda',
    widget_help_title: 'Ayuda',
    widget_help_body: 'Escribe tu pregunta abajo y un agente te ayudará.',
    widget_aria_chat_region: 'Conversación de chat',
    widget_aria_message_list: 'Lista de mensajes',
    widget_aria_close: 'Cerrar la ventana de chat',
    widget_aria_send: 'Enviar mensaje',
    widget_aria_locale_toggle: 'Cambiar idioma'
  }
};

const SUPPORTED_LOCALES = Object.freeze(Object.keys(STRINGS));
const DEFAULT_LOCALE = 'en';

function assertLocale(locale) {
  if (typeof locale !== 'string' || !Object.prototype.hasOwnProperty.call(STRINGS, locale)) {
    throw new Error('Unsupported locale: ' + String(locale));
  }
}

function assertKey(locale, key) {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error('Invalid string key: ' + String(key));
  }
  if (!Object.prototype.hasOwnProperty.call(STRINGS[locale], key)) {
    throw new Error('Missing string key "' + key + '" for locale "' + locale + '"');
  }
}

function resolveLocale(config) {
  const configured = config && typeof config.locale_default === 'string'
    ? config.locale_default
    : DEFAULT_LOCALE;
  if (!Object.prototype.hasOwnProperty.call(STRINGS, configured)) {
    throw new Error('Unsupported locale_default: ' + configured);
  }
  return configured;
}

function t(locale, key, params) {
  assertLocale(locale);
  assertKey(locale, key);
  let value = STRINGS[locale][key];
  if (params && typeof params === 'object') {
    value = value.replace(/\{(\w+)\}/g, function (match, name) {
      if (!Object.prototype.hasOwnProperty.call(params, name)) {
        throw new Error('Missing interpolation parameter "' + name + '" for key "' + key + '"');
      }
      return String(params[name]);
    });
  }
  return value;
}

function createTranslator(config) {
  let currentLocale = resolveLocale(config);
  return {
    get locale() {
      return currentLocale;
    },
    setLocale: function (locale) {
      assertLocale(locale);
      currentLocale = locale;
    },
    toggleLocale: function () {
      currentLocale = currentLocale === 'en' ? 'es' : 'en';
      return currentLocale;
    },
    t: function (key, params) {
      return t(currentLocale, key, params);
    },
    availableLocales: function () {
      return SUPPORTED_LOCALES.slice();
    }
  };
}

function validateStringTables() {
  const locales = SUPPORTED_LOCALES;
  if (locales.length < 2) {
    throw new Error('At least two locales are required');
  }
  const reference = locales[0];
  const referenceKeys = Object.keys(STRINGS[reference]).sort();
  for (let i = 1; i < locales.length; i += 1) {
    const locale = locales[i];
    const keys = Object.keys(STRINGS[locale]).sort();
    if (keys.length !== referenceKeys.length) {
      throw new Error('Locale "' + locale + '" has a different number of keys than "' + reference + '"');
    }
    for (let j = 0; j < referenceKeys.length; j += 1) {
      if (keys[j] !== referenceKeys[j]) {
        throw new Error('Locale "' + locale + '" is missing key "' + referenceKeys[j] + '"');
      }
    }
    for (let j = 0; j < referenceKeys.length; j += 1) {
      const key = referenceKeys[j];
      if (STRINGS[locale][key] === STRINGS[reference][key]) {
        throw new Error('Locale "' + locale + '" value for key "' + key + '" must differ from "' + reference + '"');
      }
    }
  }
  return true;
}

module.exports = {
  STRINGS: STRINGS,
  SUPPORTED_LOCALES: SUPPORTED_LOCALES,
  DEFAULT_LOCALE: DEFAULT_LOCALE,
  resolveLocale: resolveLocale,
  t: t,
  createTranslator: createTranslator,
  validateStringTables: validateStringTables
};