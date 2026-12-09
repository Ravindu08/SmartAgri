import { describe, expect, it } from 'vitest';
import { parseImport, readCsv } from './csv';

const cells = (text: string) => readCsv(text).map((r) => r.cells);

describe('readCsv', () => {
  it('keeps a comma inside quotes', () => {
    expect(cells('"Perera, Kamal",kamal@example.com')).toEqual([
      ['Perera, Kamal', 'kamal@example.com'],
    ]);
  });

  it('reads doubled quotes, CRLF, a byte-order mark and spaces before a quote', () => {
    expect(cells('﻿name,email\r\n "Kamal ""KP"" Perera", a@b.lk\r\n')).toEqual([
      ['name', 'email'],
      ['Kamal "KP" Perera', 'a@b.lk'],
    ]);
  });

  it('counts lines across blank lines and a quoted line break', () => {
    expect(readCsv('h\n\n"two\nlines",x\nlast').map((r) => r.line)).toEqual([1, 3, 5]);
  });
});

describe('parseImport', () => {
  it('reports the lines it cannot use', () => {
    const toRecord = ([name, email]: string[]) =>
      name && email?.includes('@') ? { name, email } : null;
    expect(parseImport('name,email\nA,a@b.lk\nB,not-an-email\n,c@d.lk', toRecord)).toEqual({
      records: [{ name: 'A', email: 'a@b.lk' }],
      rejected: [3, 4],
    });
  });
});
