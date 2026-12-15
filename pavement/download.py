from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib, time, requests, struct
import zipfile, zlib

# The version-1 Figshare archive stores complete country ZIPs without re-compression.
# Byte ranges let us verify each requested member's CRC without fetching the 13 GB release.
RELEASE = 'https://ndownloader.figshare.com/files/38030910'
SIZE = 13264172619
WORK = Path(__file__).resolve().parent / 'work'

def get_range(first, last):
    for attempt in range(4):
        try:
            response = requests.get(RELEASE, headers={'Range': f'bytes={first}-{last}'}, timeout=(15, 60))
            response.raise_for_status()
            if response.headers.get('Content-Range') != f'bytes {first}-{last}/{SIZE}':
                raise ValueError(f'Unexpected byte range {response.headers.get("Content-Range")}')
            if len(response.content) != last - first + 1:
                raise ValueError('Incomplete range')
            return response.content
        except (requests.RequestException, ValueError):
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)

def country_archive(country, offset):
    path = WORK / f'{country}.zip'
    header = get_range(offset, offset + 255)
    fields = struct.unpack_from(zipfile.structFileHeader, header)
    name_length, extra_length = fields[-2:]
    assert header[30:30+name_length].decode() == f'RDD2022/{country}.zip'
    assert fields[zipfile._FH_COMPRESSION_METHOD] == zipfile.ZIP_STORED
    first = offset + 30 + name_length + extra_length
    size = fields[zipfile._FH_COMPRESSED_SIZE]
    desired_crc = fields[zipfile._FH_CRC]
    if not path.exists():
        chunk = 4 * 1024 * 1024
        parts = [(first + i, first + min(i+chunk, size)-1) for i in range(0, size, chunk)]
        partial = path.with_suffix('.partial')
        with ThreadPoolExecutor(6) as workers, partial.open('wb') as file:
            for part in workers.map(lambda bounds: get_range(*bounds), parts):
                file.write(part)
        partial.replace(path)
    crc = 0
    sha = hashlib.sha256()
    with path.open('rb') as file:
        for data in iter(lambda: file.read(2**20), b''):
            crc = zlib.crc32(data, crc)
            sha.update(data)
    if crc != desired_crc or path.stat().st_size != size:
        raise ValueError(f'Redownload the corrupt archive at {path}')
    print(country, size, sha.hexdigest(), flush=True)

if __name__ == '__main__':
    WORK.mkdir(exist_ok=True)
    for country, offset in [('Czech', 352223767), ('India', 609341032)]:
        country_archive(country, offset)
