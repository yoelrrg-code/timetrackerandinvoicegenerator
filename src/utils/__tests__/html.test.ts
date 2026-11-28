import { escapeHtml, escapeHtmlMultiline } from '../html';

describe('escapeHtml', () => {
  it.each([
    ['&', '&amp;'],
    ['<', '&lt;'],
    ['>', '&gt;'],
    ['"', '&quot;'],
    ["'", '&#39;'],
  ])('escapes %p as %p', (input, expected) => {
    expect(escapeHtml(input)).toBe(expected);
  });

  it('neutralizes a combined XSS payload', () => {
    const payload = `<img src=x onerror="alert('xss')">&<script>alert("x")</script>`;
    const escaped = escapeHtml(payload);
    expect(escaped).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    );
    expect(escaped).not.toMatch(/[<>"']/);
  });

  it('escapes an already escaped entity again', () => {
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
  });

  it('leaves plain text untouched', () => {
    expect(escapeHtml('Invoice #42 - ACME, Inc.')).toBe('Invoice #42 - ACME, Inc.');
  });

  it('returns an empty string for null and undefined', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('stringifies other values', () => {
    expect(escapeHtml(0)).toBe('0');
    expect(escapeHtml(42.5)).toBe('42.5');
    expect(escapeHtml(false)).toBe('false');
  });
});

describe('escapeHtmlMultiline', () => {
  it.each([
    ['a\nb', 'a<br />b'],
    ['a\r\nb', 'a<br />b'],
    ['a\rb', 'a<br />b'],
    ['a\n\nb', 'a<br /><br />b'],
    ['\n\r', '<br /><br />'],
    ['no newline', 'no newline'],
  ])('converts %p to %p', (input, expected) => {
    expect(escapeHtmlMultiline(input)).toBe(expected);
  });

  it('escapes markup but keeps the generated line breaks', () => {
    expect(escapeHtmlMultiline('<b>\n</b>')).toBe('&lt;b&gt;<br />&lt;/b&gt;');
  });

  it('returns an empty string for null and undefined', () => {
    expect(escapeHtmlMultiline(null)).toBe('');
    expect(escapeHtmlMultiline(undefined)).toBe('');
  });
});
