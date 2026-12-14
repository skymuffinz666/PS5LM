#!/usr/bin/env python3
# Saved 2026-12-14 from michallo1991's gist 8c588ea7d26246b8449b47a833458f1b
# (cobanov/PS5LM#154): offline check/repair/restore of the fPKG CNT metadata
# header signature - the 0x80F00101 HEADERSIGN case (#164's mount_image.bin
# vs pkg_meta modulus mix-up). Repair touches ~700 metadata bytes only.
"""Check and repair the metadata header of a PS5 fPKG (error 0x80F00101 / HEADERSIGN).

The PS5 installer verifies the RSA-3072 signature of the 0x1000-byte ``\x7FCNT``
metadata header before it copies any game data.  If a package was re-signed with the
wrong key (for example with the modulus from ``mount_image.bin`` instead of the
PKG-metadata modulus), the console stops after the first 128 KiB with::

    0x80F00101  SCE_NP_DRM_CONTENT_ERROR_HEADERSIGN

This tool reproduces the signature scheme used by pprpack / ps5upload / LibProsperoPKG:
the 32-byte SHA3-256 of the header region is PKCS#1 v1.5 padded and raised to the
public exponent of the PS5 PKG-metadata RSA-3072 key; the 384-byte result is stored
at CNT+0x1000.  Verification only needs the public modulus, so ``check`` works offline
and never touches the file.

Usage:
    python ps5pkgfix.py check  <package.pkg>
    python ps5pkgfix.py repair <package.pkg>          # dry run, shows the diff
    python ps5pkgfix.py repair <package.pkg> --apply  # write (keeps a backup)
    python ps5pkgfix.py restore <package.pkg>         # undo the last repair

Only the metadata region is edited: a few hundred bytes, never the game data.
No third-party modules are required.
"""

import argparse
import hashlib
import struct
import sys
from pathlib import Path

# PS5 PKG-metadata RSA-3072 modulus (the key fPKG installers accept).
# Published in LibProsperoPKG (pkg_meta_rsa_key.pem) and ps5upload (keys.rs).
METADATA_MODULUS = bytes.fromhex(
    "ab1dbd4339493316a35c404e2c2297b833685c1ad354e8c5ba7888d1b0faf25a"
    "8f14aa06528fa465866ed42303d300910bd9d84101fe54c12bfc4f7f9c3a7ac9"
    "1333fd2cdccb1400761ade5c2ebca0116d8c304b8b47f33c413772849e9e1d18"
    "3b4d7bbc994c37ed7887d48694234b71accb4db95070336618976ed67b1c401a"
    "2113d439880340499f656b7aeeb386c06798c2d144ebb584b5657b28e2909449"
    "31799b0b09b271a1d9370bfe4f84bacc78ea3c917d300d53d5c56a340b2b0756"
    "080f28325363eb9bc84eb91d70468eef8bd4ab302f13f30041709579caa54e8b"
    "d7642356ec85230a1514e00667568423081d6439968833a51c5b2fc7b6ef0062"
    "3fb725899a2967cbc14ceeaefe8747280295a31c908959b37eceb0064182c533"
    "664ded6355ff313cf82a891a42dc88655fddfe71e650e51b1490a888ce38d6fb"
    "850e20d12408cdb0f0efab2ff19f9a95802d437560c0c986c5f2cbb20e2b897f"
    "6bcb67a5657b4724dbda2cb38fe23d738cf26f8cc06e0f1221fe740d0e368171"
)

E = 65537

FIH_MAGIC = 0x7F464948
CNT_MAGIC = 0x7F434E54
CNT_HEADER = 0x1000
SIGNATURE_AT = 0x1000
PACKAGE_DIGEST_AT = 0xFE0
FIH_BLOCK = 0x10000

# Entry ids (see ps5upload cnt.rs / LibProsperoPKG).
DIGESTS = 0x0001
ENTRY_KEYS = 0x0010
IMAGE_KEY = 0x0020
GENERAL_DIGESTS = 0x0080
METAS = 0x0100
ENTRY_NAMES = 0x0200
IMAGE_DIGESTS = 0x040A
PLAYGO_CHUNK = 0x1001
ICON0_PNG = 0x1200
ICON0_DDS = 0x1280
PARAM_JSON = 0x2000
PLAYGO_HASH_TABLE = 0x2010
PLAYGO_FICM = 0x2011

SYSTEM_DIGEST_IDS = (
    0x100D,  # SAVE_DATA_PNG
    0x1200,  # ICON0_PNG
    0x1220,  # PIC0_PNG
    0x1240,  # SND0_AT9
    0x1280,  # ICON0_DDS
    0x12A0,  # PIC0_DDS
    0x12C0,  # PIC1_DDS
    0x2060,  # PIC2_DDS
)

PROTECTED_FLAG = 0x80000000


def sha3(data):
    return hashlib.sha3_256(data).digest()


def be16(buf, at):
    return struct.unpack_from(">H", buf, at)[0]


def be32(buf, at):
    return struct.unpack_from(">I", buf, at)[0]


def be64(buf, at):
    return struct.unpack_from(">Q", buf, at)[0]


def le64(buf, at):
    return struct.unpack_from("<Q", buf, at)[0]


def pkcs1_encrypt(modulus, message):
    """00 02 <non-zero padding> 00 <message>, raised to the public exponent."""
    k = len(modulus)
    if len(message) + 11 > k:
        raise ValueError("message too long for the modulus")
    block = bytearray(k)
    block[1] = 0x02
    for i in range(2, k - len(message) - 1):
        block[i] = 0xFF
    block[k - len(message):] = message
    value = pow(int.from_bytes(block, "big"), E, int.from_bytes(modulus, "big"))
    return value.to_bytes(k, "big")


class Container:
    """The CNT metadata container of one package, loaded into memory."""

    def __init__(self, path):
        self.path = Path(path)
        with self.path.open("rb") as f:
            fih = f.read(FIH_BLOCK)
            if len(fih) < 0x100:
                raise SystemExit("file is too short to be a PS5 package")
            if be32(fih, 0) != FIH_MAGIC:
                raise SystemExit("not a PS5 package (bad FIH magic)")
            self.fih = fih
            self.cnt_offset = le64(fih, 0x58)
            f.seek(self.cnt_offset)
            head = f.read(CNT_HEADER)
            if len(head) < CNT_HEADER or be32(head, 0) != CNT_MAGIC:
                raise SystemExit("bad CNT magic at the metadata offset")
            self.count = be32(head, 0x10)
            table = be32(head, 0x18)
            self.body_offset = be64(head, 0x20)
            self.body_size = be64(head, 0x28)
            self.sc_entries = be16(head, 0x14)
            f.seek(self.cnt_offset)
            probe = f.read(CNT_HEADER)
            table_at = table
            f.seek(self.cnt_offset + table_at)
            rows = f.read(self.count * 32)
            self.entries = []
            end = max(table_at + self.count * 32,
                      self.body_offset + self.body_size,
                      CNT_HEADER + 0x180)
            for i in range(self.count):
                row = rows[i * 32:i * 32 + 24]
                if len(row) < 24:
                    raise SystemExit("truncated entry table")
                eid, _, flags, _, off, size = struct.unpack(">6I", row)
                self.entries.append((eid, flags, off, size))
                end = max(end, off + size)
            f.seek(self.cnt_offset)
            data = f.read(end)
        if len(data) < end:
            raise SystemExit("package is truncated inside the metadata container")
        self.cnt = bytearray(data)
        self._by_id = {e[0]: e for e in self.entries}

    # -- accessors ---------------------------------------------------------
    def entry(self, eid):
        return self._by_id.get(eid)

    def payload(self, eid):
        e = self.entry(eid)
        return None if e is None else bytes(self.cnt[e[2]:e[2] + e[3]])

    def digest(self, eid):
        p = self.payload(eid)
        return None if p is None else sha3(p)

    def header_digest(self):
        return sha3(bytes(self.cnt[:SIGNATURE_AT]))

    def signature_ok(self):
        stored = bytes(self.cnt[SIGNATURE_AT:SIGNATURE_AT + len(METADATA_MODULUS)])
        return stored == pkcs1_encrypt(METADATA_MODULUS, self.header_digest())

    # -- checks ------------------------------------------------------------
    def check(self):
        results = []

        def report(name, ok, note=""):
            results.append((name, bool(ok), note))

        cnt = self.cnt
        report("package digest (0xFE0)", sha3(bytes(cnt[:PACKAGE_DIGEST_AT])) ==
               bytes(cnt[PACKAGE_DIGEST_AT:SIGNATURE_AT]))

        rollup = be32(cnt, 0x1C)
        report("header rollup (0x100)",
               sha3(bytes(cnt[self.body_offset:self.body_offset + rollup])) ==
               bytes(cnt[0x100:0x120]))

        pre = b""
        ok_entries = True
        for eid in (ENTRY_KEYS, IMAGE_KEY, GENERAL_DIGESTS):
            p = self.payload(eid)
            if p is None:
                ok_entries = False
                break
            pre += p
        metas = self.entry(METAS)
        if ok_entries and metas:
            pre += bytes(cnt[metas[2]:metas[2] + self.sc_entries * 32])
            report("second rollup (0x120)", sha3(pre) == bytes(cnt[0x120:0x140]))
        else:
            report("second rollup (0x120)", False, "missing entries")

        report("body digest (0x160)",
               sha3(bytes(cnt[self.body_offset:self.body_offset + self.body_size])) ==
               bytes(cnt[0x160:0x180]))

        report("FIH digest (0x460)",
               sha3(self.fih) == bytes(cnt[0x460:0x480]))

        table = self.payload(DIGESTS)
        report("digest table digest (0x140)",
               table is not None and sha3(table) == bytes(cnt[0x140:0x160]))

        image_key = self.entry(IMAGE_KEY)
        imagedigs = self.entry(IMAGE_DIGESTS)
        report("descriptor pairs (0x510)",
               image_key is not None and imagedigs is not None and
               (be32(cnt, 0x510), be32(cnt, 0x514)) == (image_key[2], image_key[3]) and
               (be32(cnt, 0x518), be32(cnt, 0x51C)) == (imagedigs[2], imagedigs[3]))

        report("image key digest (0x520)",
               self.digest(IMAGE_KEY) is not None and
               self.digest(IMAGE_KEY) == bytes(cnt[0x520:0x540]))
        report("image digests digest (0x540)",
               self.digest(IMAGE_DIGESTS) is not None and
               self.digest(IMAGE_DIGESTS) == bytes(cnt[0x540:0x560]))

        bad = []
        if table is None or len(table) < self.count * 32:
            report("entry digests", False, "missing digest table")
        else:
            for i, (eid, flags, off, size) in enumerate(self.entries):
                slot = table[i * 32:(i + 1) * 32]
                if eid == DIGESTS:
                    if any(slot):
                        bad.append(f"{eid:#06x} self slot is not zero")
                    continue
                data = bytes(cnt[off:off + size])
                ok = slot == sha3(data)
                if not ok and flags & PROTECTED_FLAG:
                    ok = slot == sha3(bytes(cnt[off:off + ((size + 15) // 16) * 16]))
                if not ok:
                    bad.append(f"{eid:#06x}")
            report("entry digests", not bad,
                   "all match" if not bad else f"stale: {', '.join(bad[:10])}")

        gd = self.payload(GENERAL_DIGESTS)
        game = self.fih[0x30:0x50]
        if gd is None or len(gd) < 0x20 + 14 * 32:
            report("general digests", False, "missing entry 0x0080")
        else:
            slot = lambda i: bytes(gd[0x20 + i * 32:0x40 + i * 32])
            pre = bytes(cnt[0x40:0x78]) + game + b"\0" * 32
            report("general digest content", slot(0) == sha3(pre))
            report("general digest game", slot(1) == game)
            report("general digest header",
                   slot(2) == sha3(bytes(cnt[0:0x40]) + bytes(cnt[0x400:0x480])))
            system = b"".join(self.digest(i) for i in SYSTEM_DIGEST_IDS
                              if self.digest(i) is not None)
            report("general digest system", slot(3) == sha3(system))
            report("general digest param",
                   self.digest(PARAM_JSON) is not None and
                   slot(5) == self.digest(PARAM_JSON))
            playgo = b"".join(self.digest(i) for i in
                              (PLAYGO_CHUNK, PLAYGO_HASH_TABLE, PLAYGO_FICM)
                              if self.digest(i) is not None)
            report("general digest playgo", slot(6) == sha3(playgo))
            report("general digest target", slot(11) == game)

        report("header signature (CNT+0x1000)", self.signature_ok())
        return results

    # -- repair (in memory) ------------------------------------------------
    def repair(self):
        """Recompute every derived field that this tool understands, then re-sign."""
        cnt = self.cnt
        changed = []

        def put(at, data, label):
            old = bytes(cnt[at:at + len(data)])
            if old != data:
                cnt[at:at + len(data)] = data
                changed.append((at, len(data), label))

        game = self.fih[0x30:0x50]
        gd_off, gd_size = self.entry(GENERAL_DIGESTS)[2:4]

        # General digests (entry 0x0080): slots 0, 1, 2, 3, 5, 6, 11.
        slot_at = lambda i: gd_off + 0x20 + i * 32
        pre = bytes(cnt[0x40:0x78]) + game + b"\0" * 32
        put(slot_at(0), sha3(pre), "general content")
        put(slot_at(1), game, "general game")
        put(slot_at(2), sha3(bytes(cnt[0:0x40]) + bytes(cnt[0x400:0x480])),
            "general header")
        system = b"".join(self.digest(i) for i in SYSTEM_DIGEST_IDS
                          if self.digest(i) is not None)
        put(slot_at(3), sha3(system), "general system")
        if self.digest(PARAM_JSON) is not None:
            put(slot_at(5), self.digest(PARAM_JSON), "general param")
        playgo = b"".join(self.digest(i) for i in
                          (PLAYGO_CHUNK, PLAYGO_HASH_TABLE, PLAYGO_FICM)
                          if self.digest(i) is not None)
        put(slot_at(6), sha3(playgo), "general playgo")
        put(slot_at(11), game, "general target")

        # Digest-table row for 0x0080 and the table's own digest.
        table_off, table_size = self.entry(DIGESTS)[2:4]
        index = next(i for i, e in enumerate(self.entries) if e[0] == GENERAL_DIGESTS)
        gd = bytes(cnt[gd_off:gd_off + gd_size])
        put(table_off + index * 32, sha3(gd), "digest table row 0x0080")
        put(0x140, sha3(bytes(cnt[table_off:table_off + table_size])),
            "digest table digest")

        # Header rollups, body and package digests.
        rollup = be32(cnt, 0x1C)
        put(0x100, sha3(bytes(cnt[self.body_offset:self.body_offset + rollup])),
            "header rollup")
        pre = b""
        for eid in (ENTRY_KEYS, IMAGE_KEY, GENERAL_DIGESTS):
            e = self.entry(eid)
            pre += bytes(cnt[e[2]:e[2] + e[3]])
        metas = self.entry(METAS)
        pre += bytes(cnt[metas[2]:metas[2] + self.sc_entries * 32])
        put(0x120, sha3(pre), "second rollup")
        put(0x160, sha3(bytes(cnt[self.body_offset:self.body_offset + self.body_size])),
            "body digest")
        put(PACKAGE_DIGEST_AT, sha3(bytes(cnt[:PACKAGE_DIGEST_AT])), "package digest")

        # Header signature: RSA-3072 PKCS#1 v1.5 over SHA3-256(header), public exponent.
        put(SIGNATURE_AT, pkcs1_encrypt(METADATA_MODULUS, self.header_digest()),
            "header signature")
        return changed

    def save(self, ranges):
        """Write only the given ranges, after saving the original bytes."""
        backup = self.path.with_suffix(self.path.suffix + ".repair-backup.bin")
        blob = bytearray()
        with self.path.open("r+b") as f:
            for at, size in ranges:
                f.seek(self.cnt_offset + at)
                blob += struct.pack("<QQ", self.cnt_offset + at, size) + f.read(size)
            backup.write_bytes(bytes(blob))
            for at, size in ranges:
                f.seek(self.cnt_offset + at)
                f.write(bytes(self.cnt[at:at + size]))
            f.flush()
        return backup


def cmd_check(path):
    pkg = Container(path)
    results = pkg.check()
    failed = [r for r in results if not r[1]]
    for name, ok, note in results:
        print(f"[{'OK  ' if ok else 'FAIL'}] {name}"
              + (f"  ({note})" if note else ""))
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    if failed and all(r[0] != "header signature (CNT+0x1000)" for r in failed):
        print("Some digests are stale, not only the signature: the package was "
              "modified after signing. 'repair' recomputes the fields it knows.")
    return 0 if not failed else 1


def cmd_repair(path, apply_changes):
    pkg = Container(path)
    before = pkg.check()
    if all(ok for _, ok, _ in before):
        print("Package is already consistent: nothing to repair.")
        return 0
    changed = pkg.repair()
    after = pkg.check()
    bad = [name for name, ok, _ in after if not ok]
    print("Repair simulation:")
    for name, ok, _ in after:
        print(f"  [{'OK  ' if ok else 'FAIL'}] {name}")
    if bad:
        print("\nRepair does not make the package fully consistent "
              f"({', '.join(bad)}). Nothing written.")
        return 1
    print(f"\n{len(changed)} field(s) would change, "
          f"{sum(size for _, size, _ in changed)} bytes in total:")
    for at, size, label in changed:
        print(f"  0x{at:06X} + {size:>4}  {label}")
    if not apply_changes:
        print("\nDry run: re-run with --apply to write the changes.")
        return 0

    backup = pkg.save([(at, size) for at, size, _ in changed])
    print(f"\nBackup of the original bytes: {backup}")

    reread = Container(path)
    after = reread.check()
    if not all(ok for _, ok, _ in after):
        print("Verification after writing failed, restoring the backup...")
        cmd_restore(path)
        return 1
    print("Written and verified.")
    return 0


def cmd_restore(path):
    pkg_path = Path(path)
    backup = pkg_path.with_suffix(pkg_path.suffix + ".repair-backup.bin")
    if not backup.exists():
        raise SystemExit(f"no backup found: {backup}")
    data = backup.read_bytes()
    with pkg_path.open("r+b") as f:
        pos = 0
        while pos < len(data):
            offset, size = struct.unpack("<QQ", data[pos:pos + 16])
            pos += 16
            f.seek(offset)
            f.write(data[pos:pos + size])
            pos += size
    print("Restored the original metadata bytes.")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Check/repair the PS5 fPKG metadata header signature (0x80F00101).")
    ap.add_argument("command", choices=("check", "repair", "restore"))
    ap.add_argument("package", type=Path)
    ap.add_argument("--apply", action="store_true",
                    help="with 'repair': actually write the changes")
    args = ap.parse_args(argv)

    if args.command == "check":
        return cmd_check(args.package)
    if args.command == "repair":
        return cmd_repair(args.package, args.apply)
    return cmd_restore(args.package)


if __name__ == "__main__":
    sys.exit(main())
