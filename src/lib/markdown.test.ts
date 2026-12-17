import { describe, expect, test } from 'bun:test';
import { markdown } from './html';

describe('markdown image figures', () => {
  test('renders a standalone same-origin image as a figure with an escaped caption', () => {
    const out = markdown('![Side-by-side comparison](/media/reviews/ben3/comparisons/product-deodorant-compare.jpg "Original comparison: input, mask, output")').value;
    expect(out).toContain('<figure class="rp-inline-figure">');
    expect(out).toContain('src="/media/reviews/ben3/comparisons/product-deodorant-compare.jpg"');
    expect(out).toContain('alt="Side-by-side comparison"');
    expect(out).toContain('<figcaption>Original comparison: input, mask, output</figcaption>');
    expect(out).toContain('loading="lazy"');
  });

  test('rejects protocol-relative, data and script URLs and escapes markup', () => {
    expect(markdown('![x](//evil.example/a.png)').value).not.toContain('<img');
    expect(markdown('![x](data:image/png;base64,AAAA)').value).not.toContain('<img');
    expect(markdown('![x](javascript:alert(1))').value).not.toContain('<img');
    const escaped = markdown('![A "quote" <b>](/media/a.webp "Cap <script>")').value;
    expect(escaped).toContain('alt="A &quot;quote&quot; &lt;b&gt;"');
    expect(escaped).not.toContain('<script>');
  });

  test('allows same-origin relative links and keeps external links safe', () => {
    const out = markdown('See the [testing interface](/media/reviews/ben3/testing-interface.html) and [source](https://example.org/x).').value;
    expect(out).toContain('<a href="/media/reviews/ben3/testing-interface.html">testing interface</a>');
    expect(out).toContain('<a href="https://example.org/x" rel="noopener noreferrer nofollow">source</a>');
    expect(markdown('[bad](//evil.example/x)').value).not.toContain('<a href="//evil');
  });

  test('leaves inline markdown image text as escaped paragraph text', () => {
    const out = markdown('Text before ![alt](/media/a.webp) after.').value;
    expect(out).not.toContain('<figure');
    expect(out).not.toContain('<img');
    expect(out).toContain('![alt](/media/a.webp)');
  });
});
