import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('csv', () => {
  it('leaves plain values as they are', () => {
    expect(csvCell('doc-0002')).toBe('doc-0002');
    expect(csvCell('Ada Okafor')).toBe('Ada Okafor');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line 1\nline 2')).toBe('"line 1\nline 2"');
  });

  it('neutralizes values a spreadsheet would run as formulas', () => {
    expect(csvCell('=HYPERLINK("http://example.test")')).toBe(
      '"\'=HYPERLINK(""http://example.test"")"',
    );
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('builds a file with a header row and CRLF line ends', () => {
    expect(
      toCsv(
        ['seq', 'event'],
        [
          ['1', 'Created “X”'],
          ['2', 'a,b'],
        ],
      ),
    ).toBe('seq,event\r\n1,Created “X”\r\n2,"a,b"\r\n');
  });
});
