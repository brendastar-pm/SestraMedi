/// <reference types="node" />
/**
 * Checks from docs/ACCESSIBILITY.md that can run without a phone: colour contrast of the
 * design tokens (WCAG 1.4.3, 1.4.6 AAA, 1.4.11) and that every touchable says what it is (4.1.2).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTES, theme, type Palette } from '../src/theme.ts';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function backgrounds(c: Palette) {
  return {
    background: c.background,
    surface: c.surface,
    userBubble: c.userBubble,
    neutralBg: c.neutralBg,
    tabActiveBg: c.tabActiveBg,
    attentionBg: c.attentionBg,
    successBg: c.successBg,
    errorBg: c.errorBg,
    infoBg: c.infoBg,
  };
}

for (const [look, c] of Object.entries(PALETTES) as [string, Palette][]) {
  test(`${look}: text and muted text: 7:1 on every background (AAA 1.4.6)`, () => {
    for (const [name, bg] of Object.entries(backgrounds(c))) {
      assert.ok(contrast(c.text, bg) >= 7, `text on ${name}`);
      assert.ok(contrast(c.textMuted, bg) >= 7, `textMuted on ${name}: ${contrast(c.textMuted, bg).toFixed(2)}`);
    }
  });

  test(`${look}: buttons, links and status words: 7:1 (AAA 1.4.6)`, () => {
    const pairs: [string, string, string][] = [
      ['onPrimary on primary', c.onPrimary, c.primary],
      ['primary link on surface', c.primary, c.surface],
      ['primary link on background', c.primary, c.background],
      ['successText on successBg', c.successText, c.successBg],
      ['attentionText on attentionBg', c.attentionText, c.attentionBg],
      ['attentionText on attentionSoft', c.attentionText, c.attentionSoft],
      ['infoText on infoBg', c.infoText, c.infoBg],
      ['danger on surface', c.danger, c.surface],
      ['danger on errorBg', c.danger, c.errorBg],
    ];
    for (const [name, fg, bg] of pairs) assert.ok(contrast(fg, bg) >= 7, `${name}: ${contrast(fg, bg).toFixed(2)}`);
  });

  test(`${look}: field edges and meaningful icons: 3:1 (1.4.11)`, () => {
    for (const [name, bg] of Object.entries({ surface: c.surface, background: c.background, neutralBg: c.neutralBg }))
      assert.ok(contrast(c.inputBorder, bg) >= 3, `inputBorder on ${name}`);
    assert.ok(contrast(c.success, c.surface) >= 3, 'success icon');
    assert.ok(contrast(c.info, c.surface) >= 3, 'info icon');
    assert.ok(contrast(c.attention, c.surface) >= 3 || look === 'standard', 'attention frame');
    assert.ok(contrast(c.infoText, c.surface) >= 7, 'infoText on surface');
    if (look === 'contrast') assert.ok(contrast(c.border, c.surface) >= 3, 'card edges show in Jak kontrast');
  });
}

test('text sizes: nothing under 14, body 18 (design rule for 60+)', () => {
  for (const [name, t] of Object.entries(theme.type)) assert.ok(t.fontSize >= 14, name);
  assert.equal(theme.type.body.fontSize, 18);
  assert.ok(theme.touch >= 44 && theme.touchMin >= 44, 'AAA 2.5.5 target size');
});

function tsxFiles(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.tsx')) out.push(p);
    }
  };
  walk('src');
  return out;
}

/** The opening tag, braces counted, so `onPress={() => a > b}` does not end it. */
function openingTag(s: string, from: number): string {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') depth--;
    else if (s[i] === '>' && depth === 0) return s.slice(from, i + 1);
  }
  return s.slice(from);
}

test('every Pressable has a role and a name TalkBack can read (4.1.2)', () => {
  const problems: string[] = [];
  for (const f of tsxFiles()) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/<(Pressable|TouchableOpacity|TouchableHighlight)\b/g)) {
      const tag = openingTag(s, m.index!);
      const line = s.slice(0, m.index).split('\n').length;
      if (tag.includes('{...')) continue;
      if (!/accessibilityRole=|\brole=/.test(tag)) problems.push(`${f}:${line} no accessibilityRole`);
      const close = s.indexOf(`</${m[1]}>`, m.index! + tag.length);
      const body = tag.endsWith('/>') ? '' : s.slice(m.index! + tag.length, close);
      const named = /accessibilityLabel=/.test(tag) || /<(Text|Label)\b/.test(body) || /\blabel=/.test(body);
      if (!named) problems.push(`${f}:${line} no text or accessibilityLabel`);
    }
  }
  assert.deepEqual(problems, []);
});

test('text can grow with the phone’s font size (1.4.4)', () => {
  for (const f of tsxFiles()) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/allowFontScaling=\{false\}/.test(s), `${f} turns off font scaling`);
    assert.ok(!/maxFontSizeMultiplier=\{1(\.\d)?\}/.test(s), `${f} caps font scaling`);
  }
});

test('the app turns with the phone (1.3.4)', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8'));
  assert.notEqual(app.expo.orientation, 'portrait');
});
