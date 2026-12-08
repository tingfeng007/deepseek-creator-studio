from pathlib import Path
import json
import tarfile
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent.parent
archives = sorted((root / 'artifacts').glob('*.tgz'))
assert len(archives) == 1, 'Expected one distribution archive'
with tarfile.open(archives[0], 'r:gz') as archive:
    entries = {member.name: member for member in archive.getmembers()}
    assert all(not member.issym() and not member.islnk() for member in entries.values()), 'Archive contains a link'
    assert all(not name.startswith('/') and '..' not in Path(name).parts for name in entries), 'Archive path escapes package'
    manifest = json.load(archive.extractfile('package/package.json'))
    expected = ['dist/v370/index.js', 'dist/v370/store.js', 'dist/client.js', 'cordis.patch.yml', 'icon.svg', 'locale/en.json', 'locale/zh.json']
    for name in expected:
        assert 'package/' + name in entries, f'Missing runtime resource: {name}'
    for export in manifest['exports'].values():
        if '*' not in export:
            assert 'package/' + export.removeprefix('./') in entries
    icon_bytes = archive.extractfile('package/icon.svg').read()
    icon = ET.fromstring(icon_bytes)
    assert icon.tag == '{http://www.w3.org/2000/svg}svg'
    assert icon.attrib['viewBox'] == '0 0 64 64'
    assert len(icon_bytes) <= 256 * 1024
    assert not any(node.tag.rsplit('}', 1)[-1] in ('script', 'foreignObject') for node in icon.iter())
    client = archive.extractfile('package/dist/client.js').read().decode('utf-8')
    host = archive.extractfile('package/dist/v370/index.js').read().decode('utf-8')
    assert '__STUDIO_CSS__' not in client
    assert str(root) not in client and str(root) not in host
    assert "from './store.js'" in host
    assert manifest['dependencies'] == {'@napi-rs/canvas': '1.1.0', 'fflate': '0.8.3', 'zod': '4.4.3'}
    assert 'node_modules' not in {Path(name).parts[1] for name in entries if len(Path(name).parts) > 1}
    print('Archive resources:', ', '.join(expected))

links = []
for path in root.rglob('*'):
    if path.is_symlink() or path.is_junction():
        links.append(str(path.relative_to(root)))
assert not links, f'Unexpected package links: {links}'
print('Distribution checks passed: complete runtime exports, valid original SVG, no source path dependency, no symlinks or junctions.')
