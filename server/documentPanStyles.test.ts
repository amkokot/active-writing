import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('document panning disables axis railing without overriding native input', () => {
  const css = readFileSync(new URL('../src/editingFramework.css', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((rule) => /scroll-axis-lock\s*:/.test(rule[2]));
  assert.equal(rules.length, 1);
  assert.equal(rules[0][1].trim(), '.manuscript-scroll, .preview-canvas, .pdf-canvas-scroll');
  assert.match(rules[0][2], /scroll-axis-lock:\s*none\s*;/);
  assert.doesNotMatch(rules[0][2], /touch-action|overflow\s*:/);
});
