export interface ParsedBookMeta {
  cleanTitle: string;
  collection: string | null;
  bookNumber: number | null;
  releaseYear: number | null;
  summary?: string;
}

export interface CanonicalAuthor {
  author: string;
  translator: string | null;
  narrator: string | null;
}

const KNOWN_BOOK_CATALOG: Array<{
  pattern: RegExp;
  cleanTitle: string;
  collection?: string;
  bookNumber?: number;
  releaseYear?: number;
  summary?: string;
}> = [
  { pattern: /revelation\s*space/i, cleanTitle: 'Revelation Space', collection: 'Revelation Space', bookNumber: 1, releaseYear: 2000 },
  { pattern: /chasm\s*city/i, cleanTitle: 'Chasm City', collection: 'Revelation Space', bookNumber: 2, releaseYear: 2001 },
  { pattern: /redemption\s*ark/i, cleanTitle: 'Redemption Ark', collection: 'Revelation Space', bookNumber: 3, releaseYear: 2002 },
  { pattern: /absolution\s*gap/i, cleanTitle: 'Absolution Gap', collection: 'Revelation Space', bookNumber: 4, releaseYear: 2003 },
  { pattern: /inhibitor\s*phase/i, cleanTitle: 'Inhibitor Phase', collection: 'Revelation Space', bookNumber: 5, releaseYear: 2021 },
  { pattern: /three[\s-]*body\s*problem/i, cleanTitle: 'The Three-Body Problem', collection: "Remembrance of Earth's Past", bookNumber: 1, releaseYear: 2008 },
  { pattern: /dark\s*forest/i, cleanTitle: 'The Dark Forest', collection: "Remembrance of Earth's Past", bookNumber: 2, releaseYear: 2008 },
  { pattern: /death'?s\s*end/i, cleanTitle: "Death's End", collection: "Remembrance of Earth's Past", bookNumber: 3, releaseYear: 2010 },
  { pattern: /\bdune\s*messiah/i, cleanTitle: 'Dune Messiah', collection: 'Dune', bookNumber: 2, releaseYear: 1969 },
  { pattern: /children\s*of\s*dune/i, cleanTitle: 'Children of Dune', collection: 'Dune', bookNumber: 3, releaseYear: 1976 },
  { pattern: /god\s*emperor\s*of\s*dune/i, cleanTitle: 'God Emperor of Dune', collection: 'Dune', bookNumber: 4, releaseYear: 1981 },
  { pattern: /heretics\s*of\s*dune/i, cleanTitle: 'Heretics of Dune', collection: 'Dune', bookNumber: 5, releaseYear: 1984 },
  { pattern: /chapterhouse.*dune/i, cleanTitle: 'Chapterhouse: Dune', collection: 'Dune', bookNumber: 6, releaseYear: 1985 },
  { pattern: /^\s*(?:01\s*[-–]\s*)?dune\s*$/i, cleanTitle: 'Dune', collection: 'Dune', bookNumber: 1, releaseYear: 1965 },
  { pattern: /metamorphosis/i, cleanTitle: 'The Metamorphosis', releaseYear: 1915 },
  { pattern: /\bthe\s*trial\b/i, cleanTitle: 'The Trial', releaseYear: 1925 },
  { pattern: /\bthe\s*castle\b/i, cleanTitle: 'The Castle', releaseYear: 1926 },
];

export function parseBookMeta(
  rawTitle: string | undefined | null,
  folder?: string | null,
  filePath?: string | null
): ParsedBookMeta {
  let text = String(rawTitle || '').trim();
  if (!text && folder) {
    text = folder.split(/[\\/]/).filter(Boolean).pop() || '';
  }
  if (!text && filePath) {
    const parts = filePath.split(/[\\/]/).filter(Boolean);
    text = parts.length >= 2 ? parts[parts.length - 2] : (parts[0] || '');
  }

  let releaseYear: number | null = null;
  let collection: string | null = null;
  let bookNumber: number | null = null;

  // Extract bracketed series [Series #1] or [Book 2]
  const bracketSeries = text.match(/\[([^\]]+?)(?:\s*#|\s+Book\s+)(\d+(?:\.\d+)?)\]/i);
  if (bracketSeries) {
    const candSeries = bracketSeries[1].trim();
    if (candSeries && !/^book$/i.test(candSeries)) collection = candSeries;
    bookNumber = parseFloat(bracketSeries[2]);
    text = text.replace(bracketSeries[0], ' ');
  }

  const parenSeries = text.match(/\(([^)]+?)\s*(?:#|Book\s+)(\d+(?:\.\d+)?)\)/i);
  if (parenSeries) {
    if (!collection) {
      const cand = parenSeries[1].trim();
      if (cand && !/^book$/i.test(cand)) collection = cand;
    }
    if (bookNumber === null) bookNumber = parseFloat(parenSeries[2]);
    text = text.replace(parenSeries[0], ' ');
  }

  // Extract leading year "2012 - Title" or "(2012)"
  const leadYear = text.match(/^\s*((?:18|19|20)\d{2})\s*[-–—_.:]+\s*/);
  if (leadYear) {
    releaseYear = parseInt(leadYear[1], 10);
    text = text.slice(leadYear[0].length);
  }
  const parenYear = text.match(/[\[(]\s*((?:18|19|20)\d{2})\s*[\])]/);
  if (parenYear) {
    if (!releaseYear) releaseYear = parseInt(parenYear[1], 10);
    text = text.replace(parenYear[0], ' ');
  }

  // Strip leading book/track prefix like "01 - ", "Book 1 - ", "02. "
  const leadNum = text.match(/^\s*(?:Book\s*)?0?(\d{1,2})\s*[-–—_.:]+\s*/i);
  if (leadNum) {
    if (bookNumber === null) bookNumber = parseInt(leadNum[1], 10);
    text = text.slice(leadNum[0].length);
  }

  // Strip common audio/edition tags
  text = text
    .replace(/\[(?:unabridged|abridged|m4b|mp3|aac|flac|\d+\s*kbps|audiobook|retail|complete)\]/gi, ' ')
    .replace(/\((?:unabridged|abridged|audiobook|complete)\)/gi, ' ')
    .replace(/\.(m4b|mp3|m4a|flac|opus|ogg|wav)$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—_.:,\s]+|[-–—_.:,\s]+$/g, '')
    .trim();

  const probe = `${text} ${rawTitle || ''} ${folder || ''}`;
  for (const entry of KNOWN_BOOK_CATALOG) {
    if (entry.pattern.test(text) || entry.pattern.test(probe)) {
      return {
        cleanTitle: entry.cleanTitle,
        collection: collection || entry.collection || null,
        bookNumber: bookNumber ?? entry.bookNumber ?? null,
        releaseYear: entry.releaseYear ?? releaseYear,
        summary: entry.summary,
      };
    }
  }

  return {
    cleanTitle: text || String(rawTitle || 'Untitled').trim(),
    collection,
    bookNumber,
    releaseYear,
  };
}

export function canonicalizeAuthor(rawAuthor: string | undefined | null): CanonicalAuthor {
  let s = String(rawAuthor || '').trim();
  let translator: string | null = null;
  let narrator: string | null = null;

  if (!s) return { author: 'Unknown', translator: null, narrator: null };

  const transMatch = s.match(/(?:translated\s+by|trans\.?|translator)\s*:?\s*([^,;()]+)/i);
  if (transMatch) {
    translator = transMatch[1].trim();
    s = s.replace(transMatch[0], ' ');
  }

  const narrMatch = s.match(/(?:narrated\s+by|read\s+by|narrator)\s*:?\s*([^,;()]+)/i);
  if (narrMatch) {
    narrator = narrMatch[1].trim();
    s = s.replace(narrMatch[0], ' ');
  }

  // Strip lifespan dates like (1883-1924)
  s = s.replace(/\(\s*\d{4}\s*[-–—]\s*\d{0,4}\s*\)/g, ' ');
  // Strip role suffixes
  s = s.replace(/\b(?:author|editor|ed\.?)\b/gi, ' ');
  // If semicolon/slash list, take primary author
  s = s.split(/[;/|]/)[0].trim();

  // Normalize "Last, First" -> "First Last"
  if (/^[^,]+,\s*[^,]+$/.test(s)) {
    const [last, first] = s.split(',').map(p => p.trim());
    if (first && last && first.length <= 40 && last.length <= 40) {
      s = `${first} ${last}`;
    }
  }

  s = s.replace(/\s+/g, ' ').replace(/^[-–—,:;\s]+|[-–—,:;\s]+$/g, '').trim();

  // Known canonical names
  if (/liu\s*cixin|cixin\s*liu/i.test(s)) s = 'Cixin Liu';

  return {
    author: s || 'Unknown',
    translator,
    narrator,
  };
}

export function inferBookGenre(
  title?: string | null,
  author?: string | null,
  collection?: string | null
): string {
  const hay = `${title || ''} ${author || ''} ${collection || ''}`.toLowerCase();
  if (/sci-?fi|dune|revelation|three-?body|dark forest|death'?s end|space|galaxy|foundation|hyperion|neuromancer|expanse|enders?|martian|hail mary|solaris|asimov|reynolds|cixin|herbert|clarke|lem/.test(hay)) {
    return 'Science Fiction';
  }
  if (/fantasy|hobbit|rings|witcher|mistborn|stormlight|sanderson|tolkien|martin|dragon|wizard|magic|wheel of time|name of the wind|malazan|discworld|pratchett/.test(hay)) {
    return 'Fantasy';
  }
  if (/kafka|metamorphosis|dostoevsky|tolstoy|orwell|huxley|austen|dickens|melville|camus|hemingway|steinbeck|joyce|faulkner|classics|iliad|odyssey/.test(hay)) {
    return 'Classics';
  }
  if (/mystery|thriller|detective|sherlock|holmes|christie|murder|crime|noir|gone girl/.test(hay)) {
    return 'Mystery';
  }
  if (/horror|lovecraft|cthulhu|dracula|frankenstein|stephen king|shining|ghost|haunting|gothic/.test(hay)) {
    return 'Horror';
  }
  if (/history|biography|sapiens|atomic habits|meditations|philosophy|science|cosmos|brief history|economics|psychology|memoir/.test(hay)) {
    return 'Non-Fiction';
  }
  return 'Fiction';
}

export function isFakeOrWikiTranscript(text: string | undefined | null): boolean {
  if (!text) return false;
  const s = text.toLowerCase();
  return (
    s.includes('from wikipedia, the free encyclopedia') ||
    s.includes('this article is about the novel') ||
    s.includes('jump to navigation') ||
    (s.includes('plot summary') && s.includes('publication history'))
  );
}
