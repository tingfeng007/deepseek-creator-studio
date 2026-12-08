function novelParagraphChunks(body) {
  const text = body == null ? '' : String(body);
  if (!text) return [];
  const parts = text.split(/(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/);
  const chunks = [];
  for (let index = 0; index < parts.length; index += 2) {
    const chunk = parts[index] + (parts[index + 1] ?? '');
    if (chunk) chunks.push(chunk);
  }
  return chunks;
}

// Preserve original whitespace in each unchanged or unselected block.
export function novelParagraphDiff(original, proposed) {
  const beforeText = original == null ? '' : String(original);
  const afterText = proposed == null ? '' : String(proposed);
  if (!beforeText && !afterText) return [];
  if (beforeText === afterText) return [{ before: beforeText, after: afterText }];
  const before = novelParagraphChunks(beforeText);
  const after = novelParagraphChunks(afterText);
  let start = 0;
  let leftEnd = before.length;
  let rightEnd = after.length;
  while (start < leftEnd && start < rightEnd && before[start] === after[start]) start++;
  while (leftEnd > start && rightEnd > start && before[leftEnd - 1] === after[rightEnd - 1]) {
    leftEnd--;
    rightEnd--;
  }
  const blocks = [];
  let nextId = 0;
  const unchanged = text => {
    if (text) blocks.push({ before: text, after: text });
  };
  const changed = (oldText, newText) => {
    if (oldText || newText) blocks.push({ id: nextId++, before: oldText, after: newText });
  };
  unchanged(before.slice(0, start).join(''));
  const left = before.slice(start, leftEnd);
  const right = after.slice(start, rightEnd);
  const width = right.length + 1;
  if (!left.length || !right.length || (left.length + 1) * width > 500000) {
    changed(left.join(''), right.join(''));
  } else {
    const changedRange = (oldStart, oldEnd, newStart, newEnd) => {
      const oldCount = oldEnd - oldStart;
      if (oldCount !== newEnd - newStart) {
        changed(left.slice(oldStart, oldEnd).join(''), right.slice(newStart, newEnd).join(''));
        return;
      }
      for (let index = 0; index < oldCount; index++) {
        changed(left[oldStart + index], right[newStart + index]);
      }
    };
    const lengths = new Uint16Array((left.length + 1) * width);
    for (let i = left.length - 1; i >= 0; i--) {
      for (let j = right.length - 1; j >= 0; j--) {
        lengths[i * width + j] = left[i] === right[j] ? 1 + lengths[(i + 1) * width + j + 1]
          : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    let oldGap = 0;
    let newGap = 0;
    while (i < left.length && j < right.length) {
      if (left[i] === right[j]) {
        changedRange(oldGap, i, newGap, j);
        unchanged(left[i]);
        oldGap = ++i;
        newGap = ++j;
      } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) i++;
      else j++;
    }
    changedRange(oldGap, left.length, newGap, right.length);
  }
  unchanged(before.slice(leftEnd).join(''));
  return blocks;
}
