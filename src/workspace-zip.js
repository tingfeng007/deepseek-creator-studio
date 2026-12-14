import * as workspaceCodec from 'fflate/browser';

const archiveLimit = 256 * 1024 * 1024;
const imageLimit = 12 * 1024 * 1024;
const imageSlots = ['mediaAssetId', 'mediaAssetIdB', 'rawAssetId', 'assetId'];

async function fileHash(bytes) {
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function packWorkspace(data, load) {
  const files = {},
    images = [];
  let size = 0;
  for (const { id, ...target } of data.imageLinks || []) {
    const bytes = await load(id);
    if (!bytes.length || bytes.length > imageLimit || (size += bytes.length) > archiveLimit)
      throw new Error('Image size limit');
    const path = 'images/' + images.length + '.' + (bytes[0] === 137 ? 'png' : bytes[0] === 255 ? 'jpg' : 'webp');
    images.push({ ...target, path, hash: await fileHash(bytes) });
    files[path] = [bytes, { level: 0 }];
  }
  const { imageLinks, ...rest } = data;
  const json = workspaceCodec.strToU8(JSON.stringify({ ...rest, images }));
  if (size + json.length > archiveLimit) throw new Error('Workspace size limit');
  return workspaceCodec.zipSync({
    'workspace.json': json,
    'sha256.txt': workspaceCodec.strToU8(await fileHash(json)),
    ...files,
  });
}

export async function unpackWorkspace(bytes, parseBackup) {
  if (bytes.length > archiveLimit + 2 * 1024 * 1024) throw new Error('Archive size limit');
  let size = 0;
  const seen = new Set();
  const files = workspaceCodec.unzipSync(bytes, {
    filter: (info) => {
      const { name, originalSize } = info;
      if (
        seen.has(name) ||
        !/^(workspace\.json|sha256\.txt|images\/\d+\.(png|jpg|webp))$/.test(name) ||
        (size += originalSize) > archiveLimit ||
        (name.startsWith('images/') && originalSize > imageLimit) ||
        ![0, 8].includes(info.compression)
      )
        throw new Error('Invalid workspace archive');
      seen.add(name);
      return true;
    },
  });
  const json = files['workspace.json'];
  if (!json || workspaceCodec.strFromU8(files['sha256.txt']) !== (await fileHash(json)))
    throw new Error('Workspace checksum mismatch');
  const raw = JSON.parse(workspaceCodec.strFromU8(json));
  const parsed = parseBackup(raw);
  if (!parsed.ok || !Array.isArray(raw.images) || raw.images.length !== seen.size - 2)
    throw new Error('Invalid archive');
  const { notes, novels } = parsed.backup;
  for (const { path, hash, post, page, slot, novel } of raw.images) {
    const image = files[path];
    if (!seen.delete(path) || !path.startsWith('images/') || hash !== (await fileHash(image)))
      throw new Error('Image checksum mismatch');
    if (Number.isInteger(novel) && novels[novel]?.book.cover && slot === 'artAssetId') {
      novels[novel].art = image;
    } else {
      const target = Number.isInteger(post) && notes[post];
      if (!target || !imageSlots.includes(slot) || !target.pages.some((p) => p.id === page))
        throw new Error('Invalid image reference');
      (target.images ??= []).push({ page, slot, image });
    }
  }
  return parsed;
}

export function collectImages(posts) {
  return posts.flatMap((note, post) =>
    note.pages.flatMap((page) =>
      imageSlots.filter((slot) => page[slot]).map((slot) => ({ post, page: page.id, slot, id: page[slot] })),
    ),
  );
}

export function archiveBase64(bytes) {
  const parts = [];
  for (let offset = 0; offset < bytes.length; offset += 24576)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24576))));
  return parts.join('');
}
