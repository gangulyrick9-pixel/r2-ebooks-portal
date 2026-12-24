export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfSentence {
  text: string;
  rects: PdfRect[];
}

export function splitParagraphIntoSentenceRanges(
  text: string
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];

  // Split on double line breaks / paragraph gaps first
  const paraRegex = /[^\n]+(?:\n(?!\n)[^\n]+)*/g;
  let paraMatch: RegExpExecArray | null;

  const hasSegmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  const segmenter = hasSegmenter
    ? new Intl.Segmenter('en', { granularity: 'sentence' })
    : null;

  while ((paraMatch = paraRegex.exec(text)) !== null) {
    const paraStart = paraMatch.index;
    const paraText = paraMatch[0];

    if (segmenter) {
      for (const seg of segmenter.segment(paraText)) {
        const raw = seg.segment;
        const lead = raw.length - raw.trimStart().length;
        const trail = raw.length - raw.trimEnd().length;
        const start = paraStart + seg.index + lead;
        const end = paraStart + seg.index + raw.length - trail;
        if (end > start) {
          ranges.push({ start, end });
        }
      }
    } else {
      const sentRegex = /[^.!?]+(?:[.!?]+["”’')\]]*|\s*$)/g;
      let sentMatch: RegExpExecArray | null;
      while ((sentMatch = sentRegex.exec(paraText)) !== null) {
        const raw = sentMatch[0];
        const lead = raw.length - raw.trimStart().length;
        const trail = raw.length - raw.trimEnd().length;
        const start = paraStart + sentMatch.index + lead;
        const end = paraStart + sentMatch.index + raw.length - trail;
        if (end > start) {
          ranges.push({ start, end });
        }
      }
    }
  }

  return ranges;
}

export async function extractPdfPageSentences(
  page: any,
  pdfjsLib: any,
  renderViewport: { transform: number[]; scale: number },
  dpr = 1
): Promise<PdfSentence[]> {
  const textContent = await page.getTextContent();

  interface RawPiece {
    str: string;
    x: number;
    yTop: number;
    baselineY: number;
    width: number;
    height: number;
  }

  const pieces: RawPiece[] = [];
  for (const item of textContent.items as Array<{
    str?: string;
    transform?: number[];
    width?: number;
    height?: number;
  }>) {
    if (!item.str || !item.str.trim() || !item.transform) continue;
    const tx = pdfjsLib.Util.transform(
      renderViewport.transform,
      item.transform
    );
    const fontHeight = Math.max(
      8 * dpr,
      Math.hypot(tx[2], tx[3]) || (item.height || 12) * renderViewport.scale
    );
    const itemWidth = Math.max(2, (item.width || 0) * renderViewport.scale);
    const x = tx[4];
    const baselineY = tx[5];
    const yTop = baselineY - fontHeight * 0.85;

    pieces.push({
      str: item.str,
      x,
      yTop,
      baselineY,
      width: itemWidth,
      height: fontHeight,
    });
  }

  pieces.sort((a, b) => {
    if (
      Math.abs(a.baselineY - b.baselineY) > Math.max(6 * dpr, a.height * 0.45)
    ) {
      return a.baselineY - b.baselineY;
    }
    return a.x - b.x;
  });

  const groupedLines: Array<{
    baselineY: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    parts: Array<{
      x: number;
      yTop: number;
      width: number;
      height: number;
      str: string;
    }>;
  }> = [];

  for (const p of pieces) {
    const last = groupedLines[groupedLines.length - 1];
    const threshold = Math.max(6 * dpr, p.height * 0.55);
    if (last && Math.abs(p.baselineY - last.baselineY) <= threshold) {
      last.parts.push({
        x: p.x,
        yTop: p.yTop,
        width: p.width,
        height: p.height,
        str: p.str,
      });
      last.minX = Math.min(last.minX, p.x);
      last.minY = Math.min(last.minY, p.yTop);
      last.maxX = Math.max(last.maxX, p.x + p.width);
      last.maxY = Math.max(last.maxY, p.yTop + p.height);
    } else {
      groupedLines.push({
        baselineY: p.baselineY,
        minX: p.x,
        minY: p.yTop,
        maxX: p.x + p.width,
        maxY: p.yTop + p.height,
        parts: [
          {
            x: p.x,
            yTop: p.yTop,
            width: p.width,
            height: p.height,
            str: p.str,
          },
        ],
      });
    }
  }

  interface OffsetSpan {
    start: number;
    end: number;
    lineIdx: number;
    rect: PdfRect;
  }

  let fullText = '';
  const offsetSpans: OffsetSpan[] = [];
  let prevLineMeta: { baselineY: number; height: number; text: string } | null =
    null;

  groupedLines.forEach((g, lineIdx) => {
    g.parts.sort((a, b) => a.x - b.x);
    const lineText = g.parts
      .map((part) => part.str.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!lineText) return;

    const lineHeight = Math.max(10 * dpr, g.maxY - g.minY);

    if (prevLineMeta) {
      const lineGap = g.baselineY - prevLineMeta.baselineY;
      const isParagraphBreak =
        lineGap > Math.max(lineHeight, prevLineMeta.height) * 1.65;
      const endsWithSoftHyphen =
        /[A-Za-z]-$/.test(fullText) && /^[a-z]/.test(lineText);

      if (isParagraphBreak) {
        fullText += '\n\n';
      } else if (endsWithSoftHyphen) {
        fullText = fullText.slice(0, -1);
        const lastSpan = offsetSpans[offsetSpans.length - 1];
        if (lastSpan && lastSpan.end > fullText.length) {
          lastSpan.end = fullText.length;
        }
      } else {
        fullText += ' ';
      }
    }

    g.parts.forEach((part, pIdx) => {
      const trimmed = part.str.replace(/\s+/g, ' ').trim();
      if (!trimmed) return;
      if (pIdx > 0 && !fullText.endsWith(' ') && !fullText.endsWith('\n')) {
        fullText += ' ';
      }
      const start = fullText.length;
      fullText += trimmed;
      const end = fullText.length;
      offsetSpans.push({
        start,
        end,
        lineIdx,
        rect: {
          x: part.x,
          y: part.yTop,
          width: Math.max(4, part.width),
          height: Math.max(10 * dpr, part.height),
        },
      });
    });

    prevLineMeta = {
      baselineY: g.baselineY,
      height: lineHeight,
      text: lineText,
    };
  });

  const sentenceRanges = splitParagraphIntoSentenceRanges(fullText);
  return sentenceRanges
    .map(({ start, end }) => {
      const text = fullText.slice(start, end).replace(/\s+/g, ' ').trim();
      if (!text) return null;

      const rectsByLine = new Map<number, PdfRect>();
      for (const span of offsetSpans) {
        if (span.end <= start || span.start >= end) continue;
        const spanLen = Math.max(1, span.end - span.start);
        const overlapStart = Math.max(start, span.start);
        const overlapEnd = Math.min(end, span.end);
        const startRatio = (overlapStart - span.start) / spanLen;
        const endRatio = (overlapEnd - span.start) / spanLen;

        const rx = span.rect.x + span.rect.width * startRatio;
        const rw = Math.max(4, span.rect.width * (endRatio - startRatio));
        const ry = span.rect.y;
        const rh = span.rect.height;

        const existing = rectsByLine.get(span.lineIdx);
        if (existing) {
          const minX = Math.min(existing.x, rx);
          const minY = Math.min(existing.y, ry);
          const maxX = Math.max(existing.x + existing.width, rx + rw);
          const maxY = Math.max(existing.y + existing.height, ry + rh);
          rectsByLine.set(span.lineIdx, {
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY,
          });
        } else {
          rectsByLine.set(span.lineIdx, { x: rx, y: ry, width: rw, height: rh });
        }
      }

      const rects = Array.from(rectsByLine.entries())
        .sort((a, b) => a[0] - b[0])
        .map((entry) => entry[1]);

      return { text, rects };
    })
    .filter((item): item is PdfSentence => item !== null && item.text.length > 0);
}
