// Tiptap standard node type definitions
interface TiptapMark {
  type: string;
  attrs?: Record<string, any>;
}

interface TiptapNode {
  type: string;
  attrs?: Record<string, any>;
  content?: TiptapNode[];
  text?: string;
  marks?: TiptapMark[];
}

interface InlinePattern {
  regex: RegExp;
  handler: (match: RegExpMatchArray) => TiptapNode | TiptapNode[];
}

/**
 * Markdown to Tiptap JSON conversion (TypeScript version)
 * Supports: headings, blockquotes, unordered/ordered lists, horizontal rules, code blocks, paragraphs.
 * Inline: images, links, bold, italic, strikethrough, inline code, hard breaks.
 */
export function markdownToTiptap(markdown: string): TiptapNode {
  // Preprocess: normalize line endings
  let text = markdown.replace(/\r\n/g, '\n').trim();
  if (!text) return { type: 'doc', content: [] };

  // Inline multi-line <svg>…</svg> (a line with text before/after the tag):
  // fold its internal line breaks into spaces so it stays part of the
  // surrounding paragraph and renders inline instead of becoming an HTML block.
  text = text.replace(/<svg\b[\s\S]*?<\/svg>/gi, (match, offset: number, full: string) => {
    const lineStart = full.lastIndexOf('\n', offset) + 1;
    const before = full.slice(lineStart, offset);
    const end = offset + match.length;
    const lineEnd = full.indexOf('\n', end);
    const after = full.slice(end, lineEnd === -1 ? full.length : lineEnd);
    const inline = before.trim() !== '' || after.trim() !== '';
    return inline ? match.replace(/\s*\n\s*/g, ' ') : match;
  });

  // Whether a line starts a block element
  function isBlockStart(line: string): boolean {
    return /^```/.test(line)
      || /^#{1,6}\s+/.test(line)
      || /^>\s?/.test(line)
      || /^[-*+]\s+/.test(line)
      || /^\d+\.\s+/.test(line)
      || /^---+$/.test(line.trim())
      || /^\$\$/.test(line.trim())
      || /^\|.*\|\s*$/.test(line.trim())
      || /^<[a-zA-Z]/.test(line.trim());
  }

  // Parse inline elements
  function parseInline(str: string): TiptapNode[] {
    const nodes: TiptapNode[] = [];
    let remaining = str;

    // Inline syntax patterns (priority from high to low)
    const inlinePatterns: InlinePattern[] = [
      // Inline math $...$ — escaped chars inside are allowed (`\$`, `\%`, `\,`,
      // and array line breaks `\\`), so a currency `$` written `\$1` stays math.
      {
        regex: /^\$((?:\\[\s\S]|[^$\\\n])+)\$/,
        handler: (match) => ({ type: 'mathInline', attrs: { latex: match[1] } })
      },
      // Inline HTML element <tag ...>...</tag>
      {
        regex: /^<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>])*)>([\s\S]*?)<\/\1>/,
        handler: (match) => ({ type: 'htmlInline', attrs: { html: match[0] } })
      },
      // Inline self-closing / void HTML tag <br> <img ...> <span ... />
      {
        regex: /^<[a-zA-Z][^>]*\/?>/,
        handler: (match) => ({ type: 'htmlInline', attrs: { html: match[0] } })
      },
      // Image ![alt](url "title") — inline by default; a paragraph that is
      // only a single image line is switched back to the block layout below.
      {
        regex: /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/,
        handler: (match) => ({
          type: 'image',
          attrs: {
            src: match[2],
            alt: match[1] || '',
            title: match[3] || null,
            inline: true
          }
        })
      },
      // Link [text](url "title")
      {
        regex: /^\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/,
        handler: (match) => {
          const innerNodes = parseInline(match[1] ?? '');
          const linkMark: TiptapMark = {
            type: 'link',
            attrs: { href: match[2], title: match[3] || null }
          };
          return innerNodes.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks ? [...node.marks, linkMark] : [linkMark];
            }
            return node;
          });
        }
      },
      // Inline code `code`
      {
        regex: /^`([^`]+)`/,
        handler: (match) => ({
          type: 'text',
          text: match[1],
          marks: [{ type: 'code' }]
        })
      },
      // Bold italic ***text***
      {
        regex: /^\*\*\*([^*]+)\*\*\*/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'bold' }, { type: 'italic' });
            }
            return node;
          });
        }
      },
      // Bold **text**
      {
        regex: /^\*\*([^*]+)\*\*/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'bold' });
            }
            return node;
          });
        }
      },
      // Bold __text__
      {
        regex: /^__([^_]+)__/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'bold' });
            }
            return node;
          });
        }
      },
      // Italic *text*
      {
        regex: /^\*([^*]+)\*/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'italic' });
            }
            return node;
          });
        }
      },
      // Italic _text_
      {
        regex: /^_([^_]+)_/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'italic' });
            }
            return node;
          });
        }
      },
      // Strikethrough ~~text~~
      {
        regex: /^~~([^~]+)~~/,
        handler: (match) => {
          const inner = parseInline(match[1] ?? '');
          return inner.map(node => {
            if (node.type === 'text') {
              node.marks = node.marks || [];
              node.marks.push({ type: 'strike' });
            }
            return node;
          });
        }
      },
      // Hard break (two spaces at end of line)
      {
        regex: /^  $/,
        handler: () => ({ type: 'hardBreak' })
      }
    ];

    while (remaining.length > 0) {
      let matched = false;

      for (const pattern of inlinePatterns) {
        const match = remaining.match(pattern.regex);
        if (match) {
          matched = true;
          const result = pattern.handler(match);
          if (Array.isArray(result)) {
            nodes.push(...result);
          } else {
            nodes.push(result);
          }
          remaining = remaining.slice(match[0].length);
          break;
        }
      }

      // Plain text
      if (!matched) {
        // A backslash before a Markdown special (`\$2.18`, `\%`) is a literal
        // escape. Handle it before chunking on specials: the `$` in `\$` would
        // otherwise start a new chunk and leave the backslash visible in tables.
        const escapeMatch = /^(\\)([!`*_~\[\]|$<>\\%])/.exec(remaining);
        if (escapeMatch) {
          nodes.push({ type: 'text', text: escapeMatch[2]! });
          remaining = remaining.slice(2);
        } else {
          const specialIndex = remaining.search(/[!`*_~\[|$<]/);
          if (specialIndex === -1) {
            nodes.push({ type: 'text', text: remaining });
            remaining = '';
          } else if (specialIndex === 0) {
            nodes.push({ type: 'text', text: remaining[0] });
            remaining = remaining.slice(1);
          } else {
            nodes.push({ type: 'text', text: remaining.slice(0, specialIndex) });
            remaining = remaining.slice(specialIndex);
          }
        }
      }
    }

    return nodes;
  }

  // Parse block elements
  function parseBlocks(mdText: string): TiptapNode[] {
    const lines = mdText.split('\n');
    const blocks: TiptapNode[] = [];
    let i = 0;
    let inCodeBlock = false;
    let codeContent: string[] = [];
    let codeLang = '';
    let codeFenceLen = 0;

    // Paragraphs: parse inline syntax per consecutive non-empty line; lines are joined with hardBreak
    function parseParaLines(lines: string[]): TiptapNode[] {
      const content: TiptapNode[] = [];
      lines.forEach((ln, idx) => {
        if (idx > 0) content.push({ type: 'hardBreak' });
        const nodes = parseInline(ln);
        // A line holding exactly one image (and nothing else) keeps the
        // block-level centred image; images mixed with text stay inline.
        const images = nodes.filter(n => n.type === 'image');
        if (images.length === 1 && nodes.length === 1) {
          images[0]!.attrs = { ...(images[0]!.attrs ?? {}), inline: false };
        }
        content.push(...nodes);
      });
      return content;
    }

    const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'track', 'wbr', 'area', 'base', 'col', 'embed', 'param']);

    // Collect a raw HTML block starting at line i (advances i).
    function collectHtmlBlock(): string {
      const first = lines[i] ?? '';
      const tagMatch = first.trim().match(/^<([a-zA-Z][\w-]*)/);
      const rootTag = tagMatch ? (tagMatch[1] ?? '').toLowerCase() : null;
      const acc: string[] = [];

      // Void elements / self-closing tags / comments: a single line.
      if (!rootTag || VOID_TAGS.has(rootTag) || /\/>\s*$/.test(first.trim())) {
        acc.push(first);
        i++;
        return acc.join('\n');
      }

      let depth = 0;
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        if (acc.length > 0 && cur.trim() === '') break;
        acc.push(cur);
        const opens = (cur.match(new RegExp(`<${rootTag}(\\s|>|/)`, 'gi')) || []).length;
        const closes = (cur.match(new RegExp(`</${rootTag}\\s*>`, 'gi')) || []).length;
        depth += opens - closes;
        i++;
        if (depth <= 0) break;
      }
      return acc.join('\n');
    }

    while (i < lines.length) {
      const line = lines[i] ?? '';

      // Code block: supports 3+ backtick fences
      const fenceMatch = line.match(/^(`{3,})(\w*)$/);
      if (fenceMatch) {
        if (!inCodeBlock) {
          inCodeBlock = true;
          codeLang = fenceMatch[2] || '';
          codeFenceLen = fenceMatch[1]?.length ?? 0;
          codeContent = [];
          i++;
          continue;
        } else if ((fenceMatch[1]?.length ?? 0) >= codeFenceLen) {
          blocks.push({
            type: 'codeBlock',
            attrs: { language: codeLang },
            content: [{ type: 'text', text: codeContent.join('\n') }]
          });
          inCodeBlock = false;
          codeFenceLen = 0;
          i++;
          continue;
        }
      }

      if (inCodeBlock) {
        codeContent.push(line);
        i++;
        continue;
      }

      // Skip empty lines
      if (line.trim() === '') {
        i++;
        continue;
      }

      // Block math: $$ ... $$ (single line or fenced across lines)
      if (/^\$\$/.test(line.trim())) {
        const acc: string[] = [];
        const rest = line.trim().slice(2);
        if (/\$\$$/.test(rest)) {
          acc.push(rest.replace(/\$\$$/, ''));
          i++;
        } else {
          if (rest) acc.push(rest);
          i++;
          while (i < lines.length && !/\$\$/.test(lines[i] ?? '')) {
            acc.push(lines[i] ?? '');
            i++;
          }
          if (i < lines.length) {
            acc.push((lines[i] ?? '').replace(/\$\$.*$/, ''));
            i++;
          }
        }
        blocks.push({ type: 'mathBlock', attrs: { latex: acc.join('\n').trim() } });
        continue;
      }

      // Standalone <img ...> (possibly with inline style/width attributes): emit a
      // native `image` node so it renders in the document flow, not in the
      // sandboxed htmlBlock iframe (which blocks same-origin image fetches).
      if (/^<img\b[^>]*>\s*$/i.test(line.trim())) {
        const tag = line.trim();
        const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1] ?? '';
        const alt = tag.match(/\balt\s*=\s*["']([^"']*)["']/i)?.[1] ?? '';
        if (src) {
          blocks.push({ type: 'image', attrs: { src, alt, title: null } });
          i++;
          continue;
        }
      }

      // Block HTML: a line starting with an HTML tag
      if (/^<[a-zA-Z]/.test(line.trim())) {
        blocks.push({ type: 'htmlBlock', attrs: { html: collectHtmlBlock() } });
        continue;
      }

      // GFM table: header row `| a | b |`, separator row `| --- | :-: |`, body rows
      if (/^\|.*\|\s*$/.test(line.trim()) && /^\|?\s*:?-{2,}/.test((lines[i + 1] ?? '').trim())) {
        const splitCells = (row: string): string[] => {
          const t = row.trim().replace(/^\|/, '').replace(/\|$/, '');
          const cells: string[] = [];
          let cur = '';
          let inMath = false;
          for (let k = 0; k < t.length; k++) {
            const ch = t[k]!;
            if (ch === '$' && t[k - 1] !== '\\') inMath = !inMath;
            if (ch === '\\' && t[k + 1] === '|') { cur += '|'; k++; continue; }
            if (ch === '|' && !inMath) { cells.push(cur.trim()); cur = ''; continue; }
            cur += ch;
          }
          cells.push(cur.trim());
          return cells;
        };
        const parseAligns = (sep: string): Array<'left' | 'center' | 'right' | null> =>
          splitCells(sep).map(c => {
            const l = c.startsWith(':'), r = c.endsWith(':');
            if (l && r) return 'center';
            if (r) return 'right';
            if (l) return 'left';
            return null;
          });
        const mkCell = (type: 'tableHeader' | 'tableCell', text: string, align: string | null): TiptapNode => ({
          type,
          attrs: { colspan: 1, rowspan: 1, colwidth: null, ...(align ? { align } : {}) },
          content: [{ type: 'paragraph', content: parseInline(text) }]
        });
        const aligns = parseAligns(lines[i + 1] ?? '');
        const headerCells = splitCells(line).map((c, k) => mkCell('tableHeader', c, aligns[k] ?? null));
        const rows: Array<{ type: string, content: TiptapNode[] }> = [{ type: 'tableRow', content: headerCells }];
        i += 2;
        while (i < lines.length && /^\|.*\|\s*$/.test((lines[i] ?? '').trim())) {
          const cells = splitCells(lines[i] ?? '');
          rows.push({
            type: 'tableRow',
            content: cells.map((c, k) => mkCell('tableCell', c, aligns[k] ?? null))
          });
          i++;
        }
        blocks.push({ type: 'table', content: rows });
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(line.trim())) {
        blocks.push({ type: 'horizontalRule' });
        i++;
        continue;
      }

      // Heading
      const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        blocks.push({
          type: 'heading',
          attrs: { level: (headingMatch[1] ?? '').length },
          content: parseInline(headingMatch[2] ?? '')
        });
        i++;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = [];
        while (i < lines.length && /^>\s?/.test(lines[i] ?? '')) {
          quoteLines.push((lines[i] ?? '').replace(/^>\s?/, ''));
          i++;
        }
        blocks.push({
          type: 'blockquote',
          content: parseBlocks(quoteLines.join('\n'))
        });
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(line)) {
        const items: TiptapNode[] = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i] ?? '')) {
          const itemText = (lines[i] ?? '').replace(/^[-*+]\s+/, '');
          items.push({
            type: 'listItem',
            content: [{ type: 'paragraph', content: parseInline(itemText) }]
          });
          i++;
        }
        blocks.push({ type: 'bulletList', content: items });
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line)) {
        const items: TiptapNode[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? '')) {
          const itemText = (lines[i] ?? '').replace(/^\d+\.\s+/, '');
          items.push({
            type: 'listItem',
            content: [{ type: 'paragraph', content: parseInline(itemText) }]
          });
          i++;
        }
        blocks.push({ type: 'orderedList', content: items });
        continue;
      }

      // Plain paragraphs (collect consecutive non-block, non-empty lines).
      // A standalone `![alt](src)` line is a block-level `<div>`, and a `<div>`
      // inside a `<p>` is invalid nesting: SSR emits `<p>…<div>…</div></p>`, the
      // browser closes the `<p>` early and hydration re-renders an extra image.
      // Emit such lines as their own top-level `image` blocks instead.
      const paraLines: string[] = [];
      while (
        i < lines.length
        && (lines[i] ?? '').trim() !== ''
        && !isBlockStart(lines[i] ?? '')
      ) {
        const standalone = /^\s*!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\)\s*$/.test(lines[i] ?? '');
        if (standalone) break;
        paraLines.push(lines[i] ?? '');
        i++;
      }
      if (paraLines.length > 0) {
        blocks.push({
          type: 'paragraph',
          content: parseParaLines(paraLines)
        });
        continue;
      }
      // Standing alone image line: top-level block node.
      const imageLine = (lines[i] ?? '').trim();
      const imageMatch = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/.exec(imageLine);
      if (imageMatch) {
        blocks.push({
          type: 'image',
          attrs: { src: imageMatch[2], alt: imageMatch[1] || '', title: imageMatch[3] || null, inline: false }
        });
        i++;
        continue;
      }
      if (i < lines.length) {
        blocks.push({ type: 'paragraph', content: parseParaLines([lines[i] ?? '']) });
        i++;
      }
    }

    // An unclosed code block may occur during streaming: also emit the accumulated content to avoid losing it
    if (inCodeBlock) {
      blocks.push({
        type: 'codeBlock',
        attrs: { language: codeLang },
        content: [{ type: 'text', text: codeContent.join('\n') }]
      });
    }

    return blocks;
  }

  return {
    type: 'doc',
    content: parseBlocks(text)
  };
}
