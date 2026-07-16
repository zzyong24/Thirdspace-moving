import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareSettingsForRead, prepareSettingsForWrite } from '../dist-electron/settings-store.js';

test('local settings remain transparent JSON and discard encryption metadata', () => {
  const input = {
    providers: { 'custom-openai': { baseUrl: 'http://127.0.0.1:8000/v1', apiKey: 'plain-key' } },
    license: { code: 'plain-code' },
    __safeStorageAvailable: true,
  };
  const output = prepareSettingsForWrite(input);
  assert.equal(output.providers['custom-openai'].apiKey, 'plain-key');
  assert.equal(output.license.code, 'plain-code');
  assert.equal('__safeStorageAvailable' in output, false);
  assert.equal(JSON.stringify(output).includes('enc1:'), false);
});

test('legacy encrypted license values can be migrated during read', () => {
  const output = prepareSettingsForRead(
    { license: { code: 'enc1:old', creditToken: 'enc1:token' } },
    (value) => typeof value === 'string' && value.startsWith('enc1:') ? `decoded:${value.slice(5)}` : value,
  );
  assert.equal(output.license.code, 'decoded:old');
  assert.equal(output.license.creditToken, 'decoded:token');
});
