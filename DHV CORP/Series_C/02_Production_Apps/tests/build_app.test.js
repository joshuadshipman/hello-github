const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { DataAppBuilder, buildApp, validateConfig, THEME } = require('../02_Production_Apps/candidatependingpromotion_build_series_c.js');

function runTests() {
  let passCount = 0;

  try {
    // Test 1: Config validation succeeds with valid config
    const validConfig = {
      name: 'Test App',
      dataSources: ['db1', 'db2'],
      uiTheme: 'sapphire'
    };
    assert.doesNotThrow(() => validateConfig(validConfig), 'Valid config should not throw');
    passCount++;

    // Test 2: Config validation fails with missing field
    const invalidConfig = {
      name: 'Test App',
      dataSources: ['db1']
    };
    assert.throws(() => validateConfig(invalidConfig), 'Invalid config should throw');
    passCount++;

    // Test 3: buildApp returns a non-empty string
    const appCode = buildApp(validConfig);
    assert(typeof appCode === 'string', 'buildApp should return a string');
    assert(appCode.length > 50, 'Generated code should be > 50 bytes');
    passCount++;

    // Test 4: Generated code includes all brand colors
    assert(appCode.includes(THEME.sapphire), 'Should include sapphire color');
    assert(appCode.includes(THEME.navy), 'Should include navy color');
    assert(appCode.includes(THEME.platinum), 'Should include platinum color');
    passCount++;

    // Test 5: No other hex colors present
    const hexColorRegex = /#[0-9a-fA-F]{6}/g;
    const foundColors = appCode.match(hexColorRegex) || [];
    const uniqueColors = new Set(foundColors);
    assert.strictEqual(uniqueColors.size, 3, 'Should have exactly 3 unique colors');
    passCount++;

    // Test 6: Generated code is valid JavaScript (no syntax errors)
    assert.doesNotThrow(() => new Function(appCode), 'Generated code should be valid JavaScript');
    passCount++;

    // Test 7: DataAppBuilder prototype pollution guard
    const builder = new DataAppBuilder();
    const maliciousSchema = {
      title: 'Pollution Test',
      type: 'object',
      properties: {
        __proto__: { type: 'string' },
        constructor: { type: 'string' },
        validProp: { type: 'string' }
      }
    };
    const parsed = builder.parseSchema(maliciousSchema);
    assert.strictEqual(parsed.properties['__proto__'], undefined, '__proto__ must be filtered');
    assert.strictEqual(parsed.properties['constructor'], undefined, 'constructor must be filtered');
    assert(parsed.properties['validProp'], 'validProp must exist');
    passCount++;

    // Test 8: generateFormHTML generates valid HTML with brand law palette
    const formHtml = builder.generateFormHTML(parsed);
    assert(formHtml.includes(THEME.sapphire), 'Form HTML includes sapphire');
    assert(formHtml.includes(THEME.navy), 'Form HTML includes navy');
    assert(formHtml.includes(THEME.platinum), 'Form HTML includes platinum');
    passCount++;

    // Test 9: renderTableView outputs table
    const tableHtml = builder.renderTableView([{ id: 1, name: 'Item 1' }]);
    assert(tableHtml.includes('<table'), 'Renders table');
    assert(tableHtml.includes('Item 1'), 'Renders cell data');
    passCount++;

    // Test 10: exportToCSV sanitizes formula injection
    const formulaData = [
      { id: '1', formula: '=cmd|/c calc' },
      { id: '2', plus: '+1234' },
      { id: '3', minus: '-5678' },
      { id: '4', at: '@SUM(A1)' }
    ];
    const csv = builder.exportToCSV(formulaData);
    assert(csv.includes("'=cmd|/c calc"), 'Formula starting with = is escaped');
    assert(csv.includes("'+1234"), 'Formula starting with + is escaped');
    assert(csv.includes("'-5678"), 'Formula starting with - is escaped');
    assert(csv.includes("'@SUM(A1)"), 'Formula starting with @ is escaped');
    passCount++;

    // Test 11: handleCrudOperation
    const createRes = builder.handleCrudOperation('CREATE', { id: 'REC-1', name: 'Test' });
    assert(createRes.success, 'CREATE succeeds');
    const readRes = builder.handleCrudOperation('READ');
    assert.strictEqual(readRes.records.length, 1, 'READ returns 1 record');
    const delRes = builder.handleCrudOperation('DELETE', { id: 'REC-1' });
    assert(delRes.success, 'DELETE succeeds');
    passCount++;

    console.log(`All tests passed. (${passCount} assertions)`);
    process.exit(0);
  } catch (err) {
    console.error(`Test failed: ${err.message}`);
    process.exit(1);
  }
}

runTests();
