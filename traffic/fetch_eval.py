"""Fetch only the annotated evaluation windows from a pinned UA-DETRAC mirror."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import struct
import time
import zipfile
import zlib

import requests


ROOT = Path(__file__).resolve().parent
CACHE = ROOT / "cache"
REVISION = "d73c8a241fd43fde0225e8080491d4b7e2b8ade8"
URL = f"https://huggingface.co/datasets/ShantyCam/ua-detrac/resolve/{REVISION}/ua-detrac-orig.zip"
# Offset from this immutable archive's ZIP64 end-of-central-directory record.
DIRECTORY_OFFSET = 9890583420
MAX_FRAMES = 500
STRIDE = 5


def fetch(start, stop=None):
    last = "" if stop is None else str(stop)
    for attempt in range(4):
        try:
            response = requests.get(URL, headers={"Range": f"bytes={start}-{last}"}, timeout=(15, 90))
            response.raise_for_status()
            if response.status_code != 206 or not response.headers["Content-Range"].startswith(f"bytes {start}-"):
                raise ValueError("Mirror did not serve the requested range")
            return response.content
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def unpack_members(job):
    folder, batch = job
    start = DIRECTORY_OFFSET + batch[0].header_offset
    # 256 bytes covers the local header, member path and ZIP64 extra fields.
    stop = DIRECTORY_OFFSET + batch[-1].header_offset + batch[-1].compress_size + 256
    missing = [item for item in batch if not (folder / Path(item.filename).name).is_file()]
    if not missing:
        return
    buffer = fetch(start, stop)
    for item in missing:
        base = DIRECTORY_OFFSET + item.header_offset - start
        if buffer[base:base + 4] != b"PK\x03\x04":
            raise ValueError(item.filename)
        compressed = base + 30 + sum(struct.unpack_from("<2H", buffer, base + 26))
        raw = buffer[compressed:compressed + item.compress_size]
        if item.compress_type == zipfile.ZIP_DEFLATED:
            raw = zlib.decompress(raw, -15)
        if len(raw) != item.file_size or zlib.crc32(raw) != item.CRC:
            raise ValueError(f"CRC/size mismatch: {item.filename}")
        (folder / Path(item.filename).name).write_bytes(raw)


def main():
    CACHE.mkdir(exist_ok=True)
    path = CACHE / "orig-directory.zip"
    if not path.exists():
        path.write_bytes(fetch(DIRECTORY_OFFSET))
    with zipfile.ZipFile(path) as archive:
        gt = sorted((i for i in archive.infolist() if "Test-Annotations-XML/" in i.filename and i.filename.endswith(".xml")), key=lambda i: i.filename)
        if len(gt) != 40:
            raise ValueError("Unexpected test sequence inventory")
        jobs = []
        for annotation in gt[::5]:
            seq = Path(annotation.filename).stem
            folder = CACHE / seq
            folder.mkdir(exist_ok=True)
            jobs.append((folder, [annotation]))
            frames = sorted((i for i in archive.infolist() if f"/{seq}/" in i.filename and i.filename.endswith(".jpg")), key=lambda i: i.filename)
            selection = frames[:MAX_FRAMES:STRIDE]
            for start in range(0, len(selection), 16):
                jobs.append((folder, selection[start:start + 16]))
            print(f"{seq}: {len(selection)} images", flush=True)
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(unpack_members, jobs))


if __name__ == "__main__":
    main()

