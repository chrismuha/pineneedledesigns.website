"""Fail closed on changed media or corrupted encrypted snapshot chunks."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1] / 'scripts' / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


backup = load('full_backup', 'backup-full-website.py')
recovery = load('full_recovery', 'unpack-full-backup.py')


class FullBackupTests(unittest.TestCase):
    def test_media_missing_changed_and_traversal_are_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            photo = root / 'photo.webp'
            photo.write_bytes(b'original')
            inventory = {'files': {'photo.webp': {'bytes': photo.stat().st_size, 'sha256': backup.digest(photo)}}}
            backup.verify_media(inventory, root)
            photo.write_bytes(b'modified')
            with self.assertRaisesRegex(ValueError, 'does not match'):
                backup.verify_media(inventory, root)
            photo.unlink()
            with self.assertRaisesRegex(ValueError, 'does not match'):
                backup.verify_media(inventory, root)
            with self.assertRaisesRegex(ValueError, 'Unsafe'):
                backup.verify_media({'files': {'../escape': {}}}, root)

    def test_chunks_reassemble_and_corruption_blocks_recovery_before_decryption(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / 'encrypted.gpg'
            source.write_bytes(b'opaque encrypted bytes')
            snapshot = root / 'snapshot'
            report = backup.retain_encrypted_archive(source, snapshot, 'F' * 40)
            self.assertEqual(len(report['chunks']), 1)
            self.assertEqual(report['encryptedArchiveSha256'], backup.digest(source))
            chunk = snapshot / report['chunks'][0]['file']
            chunk.write_bytes(b'corruption')
            with self.assertRaisesRegex(ValueError, 'verification failed'):
                recovery.unpack(snapshot, root / 'unavailable-key', root / 'recovered')
            self.assertFalse((root / 'recovered').exists())

    def test_private_outputs_cannot_enter_git_checkouts_or_overwrite_existing_folders(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / '.git').write_text('gitdir: somewhere-private')
            with self.assertRaisesRegex(ValueError, 'Git checkout'):
                recovery.unpack(root, root / 'key', root / 'plaintext')
            with self.assertRaisesRegex(ValueError, 'already exist'):
                recovery.unpack(root, root / 'key', root)


if __name__ == '__main__':
    unittest.main()
