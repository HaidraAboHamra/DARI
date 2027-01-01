import { describe, expect, it } from 'vitest';
import { csvToProducts, parseCsv } from '../csv';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, CRLF and BOM', () => {
    expect(parseCsv('﻿a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });
});

describe('csvToProducts', () => {
  it('accepts Arabic headers and reads prices in new lira', () => {
    expect(csvToProducts('الاسم,السعر,القسم,المخزون\nكنافة,"1,450",حلويات,\nمعمول,٣٠٠٫٥,,12')).toEqual([
      { name: 'كنافة', price: 145_000, section: 'حلويات' },
      { name: 'معمول', price: 30_050, stock: 12 },
    ]);
  });
});
