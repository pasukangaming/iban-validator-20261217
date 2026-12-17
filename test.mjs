// Tests for main.ts: run it as the grader does (files in an input
// directory, answers in an output directory, via the
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR overrides) and compare
// against a slow, independent reference written straight from the
// brief (string functions + BigInt mod 97).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function referenceLine(line) {
  const s = line.replaceAll(' ', '').toUpperCase();
  if (!/^[A-Z]{2}/.test(s)) return 'XX INVALID';
  const cc = s.slice(0, 2); // may itself be "XX", which can be valid
  if (s.length < 15 || s.length > 34) return cc + ' INVALID';
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) return cc + ' INVALID';
  const rearranged = s.slice(4) + s.slice(0, 4);
  let digits = '';
  for (const ch of rearranged) {
    digits += ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
  }
  return cc + (BigInt(digits) % 97n === 1n ? ' VALID' : ' INVALID');
}

function runMain(input) {
  const dir = mkdtempSync(join(tmpdir(), 'iban-test-'));
  const inDir = join(dir, 'input');
  const outDir = join(dir, 'output');
  execFileSync('mkdir', ['-p', inDir, outDir]);
  writeFileSync(join(inDir, 'case.in'), input, 'utf8');
  execFileSync(process.execPath, [join(here, 'main.ts')], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return readFileSync(join(outDir, 'case.out'), 'utf8');
}

function check(name, lines) {
  const input = lines.length ? lines.join('\n') + '\n' : '';
  const expected = lines.map(referenceLine).join('\n') + (lines.length ? '\n' : '');
  const actual = runMain(input);
  if (actual !== expected) {
    console.error('FAIL', name);
    const a = actual.split('\n');
    const e = expected.split('\n');
    for (let k = 0; k < Math.max(a.length, e.length); k++) {
      if (a[k] !== e[k]) console.error(' line', k, JSON.stringify(lines[k]), 'expected', e[k], 'got', a[k]);
    }
    process.exit(1);
  }
  console.log('ok', name, lines.length, 'lines');
}

// The brief's sample, with its expected answers known by hand.
{
  const actual = runMain('GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 01\n12345\n');
  if (actual !== 'GB VALID\nDE INVALID\nXX INVALID\n') {
    console.error('FAIL brief sample:', JSON.stringify(actual));
    process.exit(1);
  }
  console.log('ok brief sample');
}

check('known IBANs and mutations', [
  'DE89370400440532013000', // valid
  'GB29NWBK60161331926819', // valid
  'FR1420041010050500013M02606', // valid
  'DE89370400440532013001', // checksum off by one
  'gb29 nwbk 6016 1331 9268 19', // lowercase + spaces
  '  Fr14 2004 1010 0505 0001 3m02 606  ',
  'XX831234567890123456', // XX can be a valid country code here
  'NO71Q1223811277', // 15 chars, valid
  'AZ17206969X829', // 14 chars: too short even though checksum passes
  'AL273010411261D26162815820287B11031', // 35 chars: too long
  'VA005729125735O2340', // check digits 00
  'RS01W904999B58R535IJ490L756', // check digits 01
  'IL9997128536H0L0OD3097218XA133605', // check digits 99, 34 chars
]);

check('edges', [
  '',
  '   ',
  'A',
  'AB',
  'G1',
  '1GB82WEST12345698765432',
  '-GB82WEST12345698765432',
  'G-B82WEST12345698765432',
  'G[B82WEST12345698765432', // '[' is not a letter
  '`GB82WEST12345698765432',
  'g{b82west12345698765432', // '{' must not upper-case into '['
  'GB8A WEST 1234 5698 7654 32', // letter in check digits
  'GB82-WEST-1234-5698-7654-32', // dashes inside
  'GB82WEST1234569876543@',
  'ÉB363604407884533003', // non-ASCII letter first
  'GÉ82540050944221304033634906526', // non-ASCII letter second
  'GI811427Ü393U9019L7W', // non-ASCII letter inside
  'DE89 3704 0044 0532 0130 00',
  'PS531',
]);

check('empty file', []);

// A file with no trailing LF still gets its last line answered.
{
  const actual = runMain('GB82WEST12345698765432');
  if (actual !== 'GB VALID\n') {
    console.error('FAIL no trailing LF:', JSON.stringify(actual));
    process.exit(1);
  }
  console.log('ok no trailing LF');
}

// Mostly empty lines: the output is far larger than the input, so
// the answer buffer has to grow.
check('many empty lines', Array(5000).fill('').concat(['GB82WEST12345698765432']));

// Randomised lines against the reference: valid-shaped strings,
// mutated ones, junk, spaces and mixed case sprinkled in.
{
  let seed = 123456789;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const alnum = letters + '0123456789';
  const lines = [];
  for (let k = 0; k < 20000; k++) {
    const kind = rnd();
    let s = '';
    if (kind < 0.7) {
      const len = 10 + Math.floor(rnd() * 30);
      s = letters[Math.floor(rnd() * 26)] + letters[Math.floor(rnd() * 26)];
      s += String(Math.floor(rnd() * 100)).padStart(2, '0');
      while (s.length < len) s += alnum[Math.floor(rnd() * 36)];
      if (kind < 0.35) {
        // Fix the check digits so the checksum passes, then maybe
        // break one character.
        const body = s.slice(4) + s.slice(0, 2) + '00';
        let digits = '';
        for (const ch of body) digits += ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
        const checkDigits = String(98n - (BigInt(digits) % 97n)).padStart(2, '0');
        s = s.slice(0, 2) + checkDigits + s.slice(4);
        if (rnd() < 0.4) {
          const pos = Math.floor(rnd() * s.length);
          s = s.slice(0, pos) + alnum[Math.floor(rnd() * 36)] + s.slice(pos + 1);
        }
      }
    } else {
      const len = Math.floor(rnd() * 40);
      const pool = alnum + ' -@[{`éÜ';
      while (s.length < len) s += pool[Math.floor(rnd() * pool.length)];
    }
    // Random spacing and case.
    let t = '';
    for (const ch of s) {
      if (rnd() < 0.15) t += ' ';
      t += rnd() < 0.3 ? ch.toLowerCase() : ch;
    }
    if (rnd() < 0.1) t = '  ' + t + ' ';
    lines.push(t);
  }
  check('randomised', lines);
}

console.log('all tests passed');
