'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_THEME,
  HEX_COLOR_REGEX,
  validateHexColor,
  sanitizeHexColor,
  resolveBrandingTheme,
  buildCssVariables
} = require('../../widget/lib/branding.js');

const widgetExports = require('../../widget/aa_chat_widget.js');

test('Responsive Layout & Tenant Branding Security (OMNI-CHAT-024)', async (t) => {

  await t.test('validateHexColor enforces strict #RRGGBB format and rejects injections', () => {
    // Valid 6-digit hex colors
    assert.equal(validateHexColor('#3B82F6'), true);
    assert.equal(validateHexColor('#172554'), true);
    assert.equal(validateHexColor('#EEF0F4'), true);
    assert.equal(validateHexColor('#000000'), true);
    assert.equal(validateHexColor('#ffffff'), true);
    assert.equal(validateHexColor('  #ABCDEF  '), true);

    // Invalid lengths
    assert.equal(validateHexColor('#123'), false, '3-digit shorthand must be rejected');
    assert.equal(validateHexColor('#12345'), false, '5-digit hex must be rejected');
    assert.equal(validateHexColor('#1234567'), false, '7-digit hex must be rejected');
    assert.equal(validateHexColor('#3B82F6FF'), false, '8-digit hex with alpha must be rejected');

    // CSS injection and function payloads
    assert.equal(validateHexColor('red; background: url(https://evil.com/x.png)'), false);
    assert.equal(validateHexColor('rgb(59, 130, 246)'), false);
    assert.equal(validateHexColor('rgba(59, 130, 246, 0.5)'), false);
    assert.equal(validateHexColor('hsl(217, 91%, 60%)'), false);
    assert.equal(validateHexColor('var(--custom-color)'), false);
    assert.equal(validateHexColor('javascript:alert(1)'), false);
    assert.equal(validateHexColor('"><script>alert(1)</script>'), false);
    assert.equal(validateHexColor('expression(alert(1))'), false);

    // Non-string or empty inputs
    assert.equal(validateHexColor(''), false);
    assert.equal(validateHexColor(null), false);
    assert.equal(validateHexColor(undefined), false);
    assert.equal(validateHexColor(123456), false);
    assert.equal(validateHexColor({}), false);
  });

  await t.test('resolveBrandingTheme defaults to canonical palette if config is missing or unverified', () => {
    // Missing or invalid config object
    assert.deepEqual(resolveBrandingTheme(null), DEFAULT_THEME);
    assert.deepEqual(resolveBrandingTheme(undefined), DEFAULT_THEME);
    assert.deepEqual(resolveBrandingTheme('invalid'), DEFAULT_THEME);
    assert.deepEqual(resolveBrandingTheme({}), DEFAULT_THEME);

    // Failed signature verification: bad signature MUST fallback to default theme
    const badSig1 = {
      signature_valid: false,
      branding: { colors: { primary: '#FF0000', navy: '#00FF00' } }
    };
    assert.deepEqual(resolveBrandingTheme(badSig1), DEFAULT_THEME);

    const badSig2 = {
      verified: false,
      theme: { primary: '#FF0000' }
    };
    assert.deepEqual(resolveBrandingTheme(badSig2), DEFAULT_THEME);

    const badSig3 = {
      bad_signature: true,
      colors: { primary: '#112233' }
    };
    assert.deepEqual(resolveBrandingTheme(badSig3), DEFAULT_THEME);
  });

  await t.test('resolveBrandingTheme applies sanitized colors from verified signed config', () => {
    const verifiedConfig = {
      verified: true,
      signature_valid: true,
      branding: {
        colors: {
          primary: '#2563EB',
          navy: '#1E3A8A',
          background: '#F8FAFC',
          panel: '#FFFFFF',
          ink: '#0F172A'
        }
      }
    };

    const resolved = resolveBrandingTheme(verifiedConfig);
    assert.equal(resolved.primary, '#2563eb');
    assert.equal(resolved.navy, '#1e3a8a');
    assert.equal(resolved.background, '#f8fafc');
    assert.equal(resolved.panel, '#ffffff');
    assert.equal(resolved.ink, '#0f172a');
  });

  await t.test('resolveBrandingTheme sanitizes malicious colors and retains defaults for invalid keys', () => {
    const mixedConfig = {
      verified: true,
      signature_valid: true,
      theme: {
        primary: 'blue; attack: true;', // invalid CSS injection
        navy: '#1E40AF',                 // valid hex
        background: '#123'              // invalid shorthand
      }
    };

    const resolved = resolveBrandingTheme(mixedConfig);
    assert.equal(resolved.primary, DEFAULT_THEME.primary, 'malicious primary falls back to canonical default');
    assert.equal(resolved.navy, '#1e40af', 'valid navy color is applied');
    assert.equal(resolved.background, DEFAULT_THEME.background, 'invalid background falls back to canonical default');
  });

  await t.test('buildCssVariables renders safe CSS custom property declarations', () => {
    const theme = {
      background: '#eef0f4',
      panel: '#ffffff',
      ink: '#0f172a',
      primary: '#3b82f6',
      navy: '#172554'
    };
    const css = buildCssVariables(theme);
    assert.ok(css.includes('--aa-bg: #eef0f4'));
    assert.ok(css.includes('--aa-panel: #ffffff'));
    assert.ok(css.includes('--aa-ink: #0f172a'));
    assert.ok(css.includes('--aa-primary: #3b82f6'));
    assert.ok(css.includes('--aa-navy: #172554'));
  });

  await t.test('aa_chat_widget.js embeds matching branding helpers', () => {
    assert.equal(typeof widgetExports.validateHexColor, 'function');
    assert.equal(typeof widgetExports.resolveBrandingTheme, 'function');

    assert.equal(widgetExports.validateHexColor('#3B82F6'), true);
    assert.equal(widgetExports.validateHexColor('red; injection'), false);

    const badSig = { signature_valid: false, theme: { primary: '#FF0000' } };
    assert.deepEqual(widgetExports.resolveBrandingTheme(badSig), widgetExports.THEME);
  });

  await t.test('aa_chat_widget.js stylesheet satisfies desktop max dimensions (400x640)', () => {
    const widgetPath = path.resolve(__dirname, '../../widget/aa_chat_widget.js');
    const source = fs.readFileSync(widgetPath, 'utf8');

    // Desktop dimensions: max 400px width x 640px height
    assert.ok(
      source.includes('max-width: 400px'),
      'panel must enforce max-width: 400px on desktop'
    );
    assert.ok(
      source.includes('max-height: 640px'),
      'panel must enforce max-height: 640px on desktop'
    );
  });

  await t.test('aa_chat_widget.js stylesheet enforces full-screen sheet under 480px and safe-area insets', () => {
    const widgetPath = path.resolve(__dirname, '../../widget/aa_chat_widget.js');
    const source = fs.readFileSync(widgetPath, 'utf8');

    // Media query for under 480px
    assert.ok(
      source.includes('@media (max-width: 480px)'),
      'widget must include @media (max-width: 480px) responsive query'
    );

    // Full-screen sheet styles
    assert.ok(
      source.includes('100vw') && source.includes('100vh'),
      'widget under 480px must scale to 100vw and 100vh'
    );

    // Safe-area insets
    assert.ok(
      source.includes('env(safe-area-inset-top'),
      'widget must support safe-area-inset-top'
    );
    assert.ok(
      source.includes('env(safe-area-inset-bottom'),
      'widget must support safe-area-inset-bottom'
    );
    assert.ok(
      source.includes('env(safe-area-inset-left'),
      'widget must support safe-area-inset-left'
    );
    assert.ok(
      source.includes('env(safe-area-inset-right'),
      'widget must support safe-area-inset-right'
    );
  });

  await t.test('clean-room compliance: verify zero process.env, zero console, zero Math.random', () => {
    const brandingPath = path.resolve(__dirname, '../../widget/lib/branding.js');
    const brandingSource = fs.readFileSync(brandingPath, 'utf8');

    assert.equal(brandingSource.includes('process.env'), false, 'branding.js must not contain process.env');
    assert.equal(brandingSource.includes('console.'), false, 'branding.js must not contain console.*');
    assert.equal(brandingSource.includes('Math.random'), false, 'branding.js must not contain Math.random');
  });
});
