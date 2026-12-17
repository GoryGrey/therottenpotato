/**
 * Tiny escaping template helper. Server-rendered HTML with no runtime
 * framework. Every interpolation is escaped unless it is already RawHtml.
 */

export class RawHtml {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

export function raw(value: string): RawHtml {
  return new RawHtml(value);
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] as string);
}

export function toHtml(value: unknown): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof RawHtml) return value.value;
  if (Array.isArray(value)) return value.map(toHtml).join('');
  return esc(value);
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): RawHtml {
  let out = strings[0] ?? '';
  for (let i = 0; i < values.length; i++) {
    out += toHtml(values[i]) + (strings[i + 1] ?? '');
  }
  return new RawHtml(out);
}

/** Render a Renderable (RawHtml | string | array) to a string. */
export function render(value: unknown): string {
  return toHtml(value);
}

/** Safe JSON for inline <script type="application/json"> or JS payloads. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Escape a string for safe use inside a JSON-LD script block. */
export function jsonLd(value: unknown): RawHtml {
  return raw(jsonForScript(value));
}

/**
 * Very small, deliberately conservative Markdown renderer for editorial body
 * copy. Supports headings, paragraphs, bold, italic, inline code, links,
 * unordered lists, blockquotes, horizontal rules and standalone images
 * (`![alt](/path "Caption")`). All input is escaped first; only a fixed set
 * of tags is produced. HTML in the source is shown as text, never executed.
 */
export function markdown(src: string): RawHtml {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;
  let inQuote = false;

  const inline = (text: string): string => {
    let s = esc(text);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(
      /(?<!!)\[([^\]]+)\]\(((?:https?:\/\/|\/(?!\/))[^)\s]+)\)/g,
      (_all, label: string, href: string) => {
        const external = /^https?:\/\//.test(href);
        return `<a href="${href}"${external ? ' rel="noopener noreferrer nofollow"' : ''}>${label}</a>`;
      },
    );
    // Autolink bare URLs. Sources are often pasted as plain links, and an
    // unciteable citation is not a citation. Trailing punctuation stays outside.
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<"]+)/g, (_all, lead: string, url: string) => {
      const trimmed = url.replace(/[.,;:]+$/, '');
      const tail = url.slice(trimmed.length);
      return `${lead}<a href="${trimmed}" rel="noopener noreferrer nofollow">${trimmed}</a>${tail}`;
    });
    return s;
  };

  const closeBlocks = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
    if (inQuote) {
      out.push('</blockquote>');
      inQuote = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeBlocks();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeBlocks();
      out.push('<hr />');
      continue;
    }
    // Standalone image, optionally with a quoted caption:
    // ![Alt text](/media/path.webp "Caption")
    const image = /^!\[([^\]]*)\]\((\/[^\s)"']+|https:\/\/[^\s)"']+)(?:\s+"([^"]*)")?\)$/.exec(trimmed);
    if (image) {
      const alt = image[1] ?? '';
      const src = image[2] ?? '';
      const caption = image[3] ?? '';
      if ((src.startsWith('/') && !src.startsWith('//')) || src.startsWith('https://')) {
        closeBlocks();
        out.push(
          `<figure class="rp-inline-figure"><img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" />${caption ? `<figcaption>${inline(caption)}</figcaption>` : ''}</figure>`,
        );
        continue;
      }
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      closeBlocks();
      const level = (heading[1] as string).length + 1; // ## -> h3
      out.push(`<h${level}>${inline(heading[2] as string)}</h${level}>`);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      if (!inQuote) {
        out.push('<blockquote>');
        inQuote = true;
      }
      out.push(`<p>${inline(trimmed.slice(2))}</p>`);
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    }
    closeBlocks();
    out.push(`<p>${inline(trimmed)}</p>`);
  }
  closeBlocks();
  return raw(out.join('\n'));
}

/** Slug helper shared by routes and seed data. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 90);
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
