# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/pasukangaming/iban-validator-20261217/rank.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/pasukangaming/iban-validator-20261217/reward.svg)](https://make.fun/c/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Bounty: https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9

`main.ts` (plain JavaScript, Node.js standard library only) reads
each `/input/<id>.in` — one candidate IBAN per line — and writes one
answer per line to `/output/<id>.out`: `<CC> VALID`, `<CC> INVALID`,
or `XX INVALID` when the first two non-space characters are not both
ASCII letters. Every line gets an answer, empty and spaces-only
lines included. `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override
the directories, which is how the tests drive it.

A line is valid iff, after removing spaces and upper-casing, it is
15–34 characters, matches `/^[A-Z]{2}\d{2}[A-Z0-9]+$/`, and the
ISO 13616 mod-97 check (first four characters moved to the end,
A–Z read as 10–35) leaves remainder 1. No country list or
per-country length is checked, so `XX…` can be valid and check
digits `00`, `01` and `99` pass when the checksum does.

## How it is fast

- One pass over the raw bytes: no UTF-8 decoding, no string
  splitting, no regular expression, no `BigInt`, no per-line
  allocation. Non-ASCII bytes are simply never ASCII letters or
  digits, which is exactly how the rules treat them.
- The first four characters are parsed separately because they move
  to the end of the checksum number; their contribution is folded
  in at the end of the line with one small multiplication
  (10⁶ mod 97 = 27).
- The rest of the line feeds a running remainder that is reduced
  mod 97 only once it passes 10⁷, so it stays a small integer
  (a letter multiplies it by 100, keeping it under 10⁹) and the
  expensive `%` runs a few times per line instead of per character.
- A line that is already decided — bad leading letters, a letter in
  the check digits, an illegal character, or a 35th character —
  skips to the next newline with `Buffer.indexOf`.
- Answers are written as bytes into one preallocated buffer (which
  doubles if a file of mostly empty lines outgrows it) and written
  out in a single `writeFileSync`.

Run the tests with `node test.mjs`: the brief's sample, known valid
IBANs and mutations, edge cases (empty lines, non-ASCII letters,
`[`/`{` neighbours of the letter range, check digits 00/01/99,
14/35-character checksum-passers), a buffer-growth case, and 20,000
randomised lines checked against an independent `BigInt` reference.
