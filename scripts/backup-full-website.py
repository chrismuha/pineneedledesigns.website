#!/usr/bin/env python3
"""Add encrypted full database/configuration snapshots to the existing media backup."""
import argparse
import base64
import datetime
import hashlib
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import tarfile
import tempfile

CHUNK_BYTES = 32 * 1024 * 1024


def digest(path):
    result = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            result.update(block)
    return result.hexdigest()


def verify_media(inventory, mirror):
    for name, expected in inventory['files'].items():
        relative = Path(name)
        if relative.is_absolute() or '..' in relative.parts:
            raise ValueError('Unsafe media path')
        path = mirror / relative
        # Reject symlinked ancestors too, including paths which escape the mirror.
        if path.is_symlink() or not path.resolve().is_relative_to(mirror.resolve()):
            raise ValueError('Unsafe media path')
        if not path.is_file() or path.stat().st_size != expected['bytes'] or digest(path) != expected['sha256']:
            raise ValueError('Media mirror does not match full database snapshot')


def retain_encrypted_archive(archive, destination, fingerprint):
    destination.mkdir(mode=0o700)
    chunks = []
    with archive.open('rb') as source:
        index = 1
        while block := source.read(CHUNK_BYTES):
            name = f'recovery.tar.gz.gpg.part-{index:04d}'
            (destination / name).write_bytes(block)
            chunks.append({'file': name, 'bytes': len(block), 'sha256': hashlib.sha256(block).hexdigest()})
            index += 1
    if not chunks:
        raise ValueError('Empty encrypted backup')
    report = {'format': 1, 'completedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'encryption': 'OpenPGP', 'recoveryKeyFingerprint': fingerprint,
              'encryptedArchiveSha256': digest(archive), 'chunks': chunks}
    (destination / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', required=True)
    parser.add_argument('--identity', required=True, type=Path)
    parser.add_argument('--destination', required=True, type=Path)
    parser.add_argument('--known-hosts', required=True, type=Path)
    parser.add_argument('--remote-root', default='/root/pineneedledesigns.website')
    parser.add_argument('--public-key', type=Path, default=Path(__file__).with_name('backup-recovery-public.asc'))
    args = parser.parse_args()
    if args.host.startswith('-') or any(c.isspace() for c in args.host):
        raise ValueError('Invalid SSH destination')
    key = args.public_key.read_bytes()
    with tempfile.TemporaryDirectory(prefix='pine-backup-key-') as home:
        listing = subprocess.run(['gpg', '--no-options', '--homedir', home, '--batch', '--with-colons', '--show-keys', str(args.public_key)], check=True, capture_output=True, text=True).stdout
    fingerprints = [line.split(':')[9] for line in listing.splitlines() if line.startswith('fpr:')]
    if not fingerprints:
        raise ValueError('Missing recovery key fingerprint')
    fingerprint = fingerprints[0]
    program = Path(__file__).with_name('export-full-backup.mjs').read_bytes()
    command = 'cd ' + shlex.quote(args.remote_root) + ' && ' + ' '.join([
        'PINE_FULL_BACKUP_EXPORT=1',
        'PINE_BACKUP_FINGERPRINT=' + shlex.quote(fingerprint),
        'PINE_BACKUP_PUBLIC_KEY_B64=' + shlex.quote(base64.b64encode(key).decode()),
        'node --input-type=module'])
    known_hosts = str(args.known_hosts.resolve()).replace('\\', '\\\\').replace('"', '\\"')
    if '\n' in known_hosts or '\r' in known_hosts:
        raise ValueError('Invalid known-hosts filename')
    ssh = ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15',
           '-o', 'StrictHostKeyChecking=yes', '-o', 'HostKeyAlias=pineneedles-production',
           '-o', 'UserKnownHostsFile="' + known_hosts + '"',
           '-i', str(args.identity), args.host, command]
    with tempfile.TemporaryDirectory(prefix='pine-full-backup-') as temporary:
        temporary = Path(temporary)
        transport = temporary / 'transport.tar'
        with transport.open('wb') as output:
            subprocess.run(ssh, input=program, stdout=output, check=True, timeout=900)
        with tarfile.open(transport) as bundle:
            members = bundle.getmembers()
            if sorted(m.name for m in members) != ['media-manifest.json', 'recovery.tar.gz.gpg'] or any(not m.isfile() for m in members):
                raise ValueError('Unexpected backup transport contents')
            for member in members:
                with bundle.extractfile(member) as source, (temporary / member.name).open('wb') as output:
                    shutil.copyfileobj(source, output)
        inventory = json.loads((temporary / 'media-manifest.json').read_text())
        verify_media(inventory, args.destination / 'site/uploads')
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        snapshots = args.destination / 'encrypted-full-snapshots'
        snapshots.mkdir(parents=True, exist_ok=True)
        destination = snapshots / stamp
        if destination.exists():
            raise ValueError('Snapshot destination already exists')
        try:
            report = retain_encrypted_archive(temporary / 'recovery.tar.gz.gpg', destination, fingerprint)
            # No record names, amounts, private identifiers, or credentials in this summary.
            report['verifiedMediaFiles'] = len(inventory['files'])
            report['snapshot'] = stamp
            (destination / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
            for chunk in report['chunks']:
                if digest(destination / chunk['file']) != chunk['sha256']:
                    raise ValueError('Encrypted chunk verification failed')
            status = args.destination / 'full-backup-status.json'
            pending = status.with_suffix('.pending')
            pending.write_text(json.dumps(report, indent=2) + '\n')
            os.replace(pending, status)
        except BaseException:
            shutil.rmtree(destination, ignore_errors=True)
            (args.destination / 'full-backup-status.pending').unlink(missing_ok=True)
            raise
    print(f'Encrypted full database and configuration snapshot saved; {report["verifiedMediaFiles"]} media files verified.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # No exception messages or subprocess output containing private data.
        raise SystemExit('Full backup failed (' + type(error).__name__ + '); previous snapshots retained.') from None
