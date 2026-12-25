#!/usr/bin/env python3
"""Verify and decrypt a full snapshot locally; never connects to a live database."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def unpack(snapshot, private_key, destination):
    if destination.exists():
        raise ValueError('Recovery destination must not already exist')
    # Decrypted customer records and configuration must never enter a Git checkout.
    if any((parent / '.git').exists() for parent in [destination, *destination.parents]):
        raise ValueError('Refusing to decrypt into a Git checkout')
    manifest = json.loads((snapshot / 'manifest.json').read_text())
    if manifest.get('format') != 1 or manifest.get('encryption') != 'OpenPGP':
        raise ValueError('Unsupported backup format')
    with tempfile.TemporaryDirectory(prefix='pnd-restore-') as temporary:
        temporary = Path(temporary)
        encrypted = temporary / 'recovery.gpg'
        with encrypted.open('wb') as output:
            for chunk in manifest['chunks']:
                if Path(chunk['file']).name != chunk['file']:
                    raise ValueError('Invalid chunk name')
                source = snapshot / chunk['file']
                if source.is_symlink() or source.stat().st_size != chunk['bytes'] or sha(source) != chunk['sha256']:
                    raise ValueError('Encrypted chunk verification failed')
                with source.open('rb') as stream:
                    shutil.copyfileobj(stream, output)
        if sha(encrypted) != manifest['encryptedArchiveSha256']:
            raise ValueError('Encrypted archive verification failed')
        home = temporary / 'gnupg'
        home.mkdir(mode=0o700)
        base = ['gpg', '--no-options', '--homedir', str(home), '--batch']
        try:
            subprocess.run(base + ['--import', str(private_key)], check=True, capture_output=True)
            decrypted = temporary / 'recovery.tar.gz'
            subprocess.run(base + ['--output', str(decrypted), '--decrypt', str(encrypted)], check=True, capture_output=True)
            with tarfile.open(decrypted, 'r:gz') as archive:
                members = archive.getmembers()
                for member in members:
                    relative = Path(member.name)
                    if relative.is_absolute() or '..' in relative.parts or relative.parts[0] != 'recovery' or not (member.isdir() or member.isfile()):
                        raise ValueError('Unsafe recovery archive entry')
                destination.mkdir(parents=True, mode=0o700)
                try:
                    for member in members:
                        target = destination / member.name
                        if member.isdir():
                            target.mkdir(parents=True, exist_ok=True, mode=0o700)
                        else:
                            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                            with archive.extractfile(member) as source, target.open('xb') as output:
                                shutil.copyfileobj(source, output)
                            target.chmod(0o600)
                    database = destination / 'recovery/database'
                    db_manifest = json.loads((database / 'manifest.json').read_text())
                    for record in db_manifest['collections'].values():
                        if Path(record['file']).name != record['file']:
                            raise ValueError('Unsafe database path')
                        data = database / record['file']
                        size = record['bytes']
                        if isinstance(size, dict):
                            size = int(next(iter(size.values())))
                        if data.stat().st_size != size or sha(data) != record['sha256']:
                            raise ValueError('Decrypted BSON verification failed')
                except BaseException:
                    shutil.rmtree(destination, ignore_errors=True)
                    raise
        finally:
            subprocess.run(['gpgconf', '--homedir', str(home), '--kill', 'gpg-agent'], capture_output=True)
    return len(db_manifest['collections'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', type=Path, required=True)
    parser.add_argument('--private-key', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    args = parser.parse_args()
    try:
        count = unpack(args.snapshot.resolve(), args.private_key.resolve(), args.destination.resolve())
        print(f'Verified and decrypted {count} database collections and recovery configuration. No database was modified.')
    except Exception as error:
        raise SystemExit('Recovery verification failed (' + type(error).__name__ + ').') from None
