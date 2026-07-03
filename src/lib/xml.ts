// RSS 2.0 + g: namespace serializer. Ported from the reference Sanghamoon
// implementation (src/lib/feeds/serializers/xml.ts), decoupled from Prisma.

export interface FeedNestedElement {
  outputPath: string;
  value: string;
}

/** A structured value that renders as child tags under a parent outputPath. */
export interface FeedNestedValue {
  children: FeedNestedElement[];
}

export type FeedValue = string | string[] | FeedNestedValue | null | undefined;

/** One feed row: { fieldKey: value }. Repeatable fields hold an array. */
export type FeedItem = Record<string, FeedValue>;

/** Maps a field key to its XML output tag (e.g. 'price' → 'g:price'). */
export interface FeedField {
  key: string;
  outputPath: string;
}

export interface SerializeOptions {
  title: string;
  link: string;
  description: string;
  /** Field order + output tags; only these keys are emitted, in this order. */
  fields: FeedField[];
  items: FeedItem[];
}

// Escapes the 5 characters with meaning in XML element content.
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isNested(value: unknown): value is FeedNestedValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as FeedNestedValue).children)
  );
}

// Renders a Google-Merchant-style RSS 2.0 document with the g: namespace.
// Works for any catalog whose fields use output tags like "g:price".
export function serializeXml(options: SerializeOptions): string {
  const { title, link, description, fields, items } = options;
  const header = `
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(link)}</link>
    <description>${escapeXml(description)}</description>`;

  const itemsXml = items.map((item) => renderItem(item, fields)).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>${header}
${itemsXml}
  </channel>
</rss>`;
}

function renderItem(item: FeedItem, fields: FeedField[]): string {
  const parts: string[] = ['    <item>'];
  for (const field of fields) {
    const raw = item[field.key];
    if (raw === null || raw === undefined) continue;
    parts.push(...renderField(field.outputPath, raw));
  }
  parts.push('    </item>');
  return parts.join('\n');
}

function renderField(outputPath: string, raw: NonNullable<FeedValue>): string[] {
  if (Array.isArray(raw)) {
    return raw.flatMap((value) => renderSingleField(outputPath, value));
  }
  return renderSingleField(outputPath, raw);
}

function renderSingleField(outputPath: string, value: string | FeedNestedValue): string[] {
  if (!isNested(value)) {
    return [`      <${outputPath}>${escapeXml(value)}</${outputPath}>`];
  }
  const childXml = value.children
    .map((child) => `        <${child.outputPath}>${escapeXml(child.value)}</${child.outputPath}>`)
    .join('\n');
  return [`      <${outputPath}>\n${childXml}\n      </${outputPath}>`];
}
