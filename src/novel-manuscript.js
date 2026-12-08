const cnNumber = '[0-9０-９〇零一二三四五六七八九十百千万两]+';
const volumeHeading = new RegExp('^(?:第' + cnNumber + '[卷部]|(?:volume|part)\\s+[\\dIVXLCDM]+)(?=$|[^a-z0-9])', 'i');
const chapterHeading = new RegExp('^(?:第' + cnNumber + '[章节回]|(?:chapter|ch\\.)\\s+[\\dIVXLCDM]+)(?=$|[^a-z0-9])', 'i');

export function numberedManuscriptHeading(title, kind, number, language) {
  const volume = kind === 'volume';
  if ((volume ? volumeHeading : chapterHeading).test(title)) return title;
  const prefix = language === 'zh' ? `第${number}${volume ? '卷' : '章'}` : `${volume ? 'Volume' : 'Chapter'} ${number}`;
  return prefix + ' ' + title;
}

export function splitManuscript(source, { bookTitle, firstVolume, unnumberedChapter }) {
  const normalized = String(source || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const nested = /^ {0,3}###[ \t]+\S/m.test(normalized);
  const volumes = [];
  let volume = null;
  let chapter = null;
  let paragraphs = [];
  let sawTopLine = false;
  const flush = () => {
    const body = paragraphs.join('\n').trim();
    paragraphs = [];
    if (!chapter && !body) return;
    if (!volume) { volume = { title: firstVolume, chapters: [] }; volumes.push(volume); }
    volume.chapters.push({ title: chapter || unnumberedChapter, body });
    chapter = null;
  };
  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    const md = /^(#{1,3})[ \t]+(.+)$/.exec(trimmed);
    const title = md ? md[2].trim() : trimmed;
    if (!sawTopLine && trimmed) {
      sawTopLine = true;
      if (title === bookTitle || (md?.[1] === '#' && !volumeHeading.test(title) && !chapterHeading.test(title))) continue;
    }
    const level = md?.[1].length || 0;
    const heading = title.length > 0 && title.length <= 160;
    if (heading && (volumeHeading.test(title) || (level === 2 && nested))) {
      flush();
      volume = { title, chapters: [] };
      volumes.push(volume);
    } else if (heading && (chapterHeading.test(title) || level >= 2)) {
      flush();
      chapter = title;
    } else {
      paragraphs.push(line);
    }
  }
  flush();
  return volumes.filter(item => item.chapters.length > 0);
}
