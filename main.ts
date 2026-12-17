// Fastest Bulk IBAN Checksum Validator in Node (make.fun).
//
// Reads each /input/<id>.in (MAKEFUN_INPUT_DIR overrides the directory)
// and writes one answer per input line to /output/<id>.out
// (MAKEFUN_OUTPUT_DIR overrides): "<CC> VALID", "<CC> INVALID", or
// "XX INVALID" when the first two non-space characters are not both
// ASCII letters. Every input line gets an answer, empty and
// spaces-only lines included (XX INVALID).
//
// A line is valid iff, after removing spaces and upper-casing, it is
// 15..34 characters, matches /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the
// ISO 13616 mod-97 check (first 4 characters moved to the end,
// A-Z read as 10..35) leaves remainder 1. No country list or
// per-country length is checked.
//
// Speed: one pass over the raw bytes, no string decoding, no regex,
// no BigInt, no per-line allocation. The first four characters are
// parsed on their own (they move to the end of the checksum number,
// so their contribution is folded in at the end of the line); the
// rest of the line feeds a running remainder that is only reduced
// mod 97 once it passes 10^7, which keeps it a small integer
// (a letter multiplies it by 100, so it stays under 10^9). Lines
// that are already decided -- bad leading letters, a letter in the
// check digits, an illegal character, or a 35th character -- skip
// straight to the next newline with Buffer.indexOf. Answers are
// written as bytes into one preallocated buffer that doubles if a
// file of mostly empty lines outgrows it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Answer every line of one input file. buf ends with LF (the caller
// adds one if missing), so the parser always meets an LF before the
// end of the buffer.
function processBuffer(buf) {
  const n = buf.length;
  let out = Buffer.allocUnsafe(n + 1024);
  let cap = out.length;
  let o = 0; // bytes written to out
  let i = 0; // read position in buf

  while (i < n) {
    // One answer line is at most 11 bytes ("XX INVALID\n").
    if (o + 11 > cap) {
      const bigger = Buffer.allocUnsafe(cap * 2 + 64);
      out.copy(bigger, 0, 0, o);
      out = bigger;
      cap = bigger.length;
    }

    // First non-space character.
    while (buf[i] === 32) i++;
    let c0 = buf[i];
    if (c0 === 10) {
      // Empty or spaces-only line.
      i++;
      out[o++] = 88; out[o++] = 88; out[o++] = 32; // "XX "
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
      continue;
    }
    if (c0 >= 97 && c0 <= 122) c0 -= 32; // a-z -> A-Z
    if (c0 < 65 || c0 > 90) {
      // Not an ASCII letter (digit, punctuation, or a byte of a
      // non-ASCII letter): no country code.
      i = buf.indexOf(10, i) + 1;
      out[o++] = 88; out[o++] = 88; out[o++] = 32; // "XX "
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
      continue;
    }

    // Second non-space character.
    i++;
    while (buf[i] === 32) i++;
    let c1 = buf[i];
    if (c1 >= 97 && c1 <= 122) c1 -= 32;
    if (c1 < 65 || c1 > 90) {
      i = buf.indexOf(10, i) + 1;
      out[o++] = 88; out[o++] = 88; out[o++] = 32; // "XX "
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
      continue;
    }

    // The two check digits.
    i++;
    while (buf[i] === 32) i++;
    const d2 = buf[i] - 48;
    if (d2 < 0 || d2 > 9) {
      i = buf.indexOf(10, i) + 1;
      out[o++] = c0; out[o++] = c1; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
      continue;
    }
    i++;
    while (buf[i] === 32) i++;
    const d3 = buf[i] - 48;
    if (d3 < 0 || d3 > 9) {
      i = buf.indexOf(10, i) + 1;
      out[o++] = c0; out[o++] = c1; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
      continue;
    }
    i++;

    // Rest of the line: the head of the checksum number. A digit
    // appends one decimal digit, a letter appends two (10..35).
    let acc = 0;
    let count = 4; // non-space characters so far
    let bad = 0;
    for (;;) {
      const c = buf[i++];
      if (c >= 48 && c <= 57) { // 0-9
        acc = acc * 10 + c - 48;
        count++;
      } else if (c >= 65 && c <= 90) { // A-Z
        acc = acc * 100 + c - 55;
        count++;
      } else if (c >= 97 && c <= 122) { // a-z
        acc = acc * 100 + c - 87;
        count++;
      } else if (c === 32) { // space: stripped
        continue;
      } else if (c === 10) { // LF: end of line
        break;
      } else {
        // Punctuation or a non-ASCII byte inside the line.
        bad = 1;
        i = buf.indexOf(10, i) + 1;
        break;
      }
      if (count > 34) {
        // Too long whatever the checksum says.
        bad = 1;
        i = buf.indexOf(10, i) + 1;
        break;
      }
      if (acc > 10000000) acc %= 97;
    }

    // Append the first four characters to the checksum number:
    // acc * 100 * 100 * 10 * 10 + (c0-55) * 10000 + (c1-55) * 100
    // + d2 * 10 + d3, all mod 97. 1000000 mod 97 is 27, and acc
    // only matters mod 97, so one small multiplication is enough.
    if (
      !bad &&
      count >= 15 &&
      (acc * 27 + ((c0 - 55) * 10000 + (c1 - 55) * 100 + d2 * 10 + d3) % 97) % 97 === 1
    ) {
      out[o++] = c0; out[o++] = c1; out[o++] = 32;
      out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73;
      out[o++] = 68; out[o++] = 10; // "VALID\n"
    } else {
      out[o++] = c0; out[o++] = c1; out[o++] = 32;
      out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
      out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // "INVALID\n"
    }
  }

  return out.subarray(0, o);
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  let buf = readFileSync(inDir + '/' + name);
  // The tests end every line with LF, the last one too. If a file
  // does not, add the missing LF so the parser always meets one
  // before the end of the buffer.
  if (buf.length > 0 && buf[buf.length - 1] !== 10) {
    buf = Buffer.concat([buf, Buffer.from([10])]);
  }
  writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', processBuffer(buf));
}
