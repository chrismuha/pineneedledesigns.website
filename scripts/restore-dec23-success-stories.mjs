import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, getMongoDatabaseName } from '../backend/src/config/index.js';
import { SuccessStory } from '../backend/src/models/SuccessStory.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mongoose = createRequire(path.join(rootDir, 'backend/package.json'))('mongoose');
const { EJSON } = mongoose.mongo.BSON;
const backupRef = 'origin/daily-backups';
const backupRoot = 'backups/pineneedledesigns.website/success-story-snapshots';
const backupCommit = '2b58568cdbe48d2c9569b123247aa288467fff44';
const backupFile = '20261223T120717073531Z.json';
const applyChanges = process.argv.includes('--apply');
const verifyBackupOnly = process.argv.includes('--verify-backup-only');
const expectedStories = [
  {
    id: 'pretty-in-pink',
    title: 'PRETTY IN PINK',
    photoSha256: 'c6c31134ae43ab93f03d20b2a3706605fcd98c38c3d4cfc483ab7d60b91b8646',
  },
  {
    id: 'the-fairy-bride',
    title: 'The Fairy Bride',
    photoSha256: 'cb6becca815063bc0732d1e3379d2859e38a20bfff47ad360075f01a5810a8e2',
  },
];
const gitText = (spec) => execFileSync('git', ['show', spec], {
  cwd: rootDir,
  encoding: 'utf8',
  maxBuffer: 40 * 1024 * 1024,
});
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const snapshotSpec = `${backupCommit}:${backupRoot}/${backupFile}`;

const fetchBackupBranch = () => {
  execFileSync('git', [
    'fetch',
    '--no-tags',
    'origin',
    'refs/heads/daily-backups:refs/remotes/origin/daily-backups',
  ], { cwd: rootDir, stdio: 'inherit' });
  execFileSync('git', ['merge-base', '--is-ancestor', backupCommit, backupRef], { cwd: rootDir });
};

const readStories = () => {
  const stories = EJSON.parse(gitText(snapshotSpec));
  if (!Array.isArray(stories)) throw new Error('The pinned success-story backup has an unexpected format.');
  const byId = new Map(stories.map((story) => [story._id, story]));

  const asBuffer = (value, label) => {
    if (Buffer.isBuffer(value)) return value;
    if (value?._bsontype === 'Binary') return Buffer.from(value.value(true));
    throw new Error(`The backup binary is invalid for ${label}.`);
  };
  return expectedStories.map((expected) => {
    const source = byId.get(expected.id);
    if (!source || source.title !== expected.title || source.published !== true || source.withoutPhoto) {
      throw new Error(`The pinned backup does not contain the expected published story: ${expected.title}.`);
    }
    const photoData = asBuffer(source.photoData, expected.title);
    if (!photoData.length || sha256(photoData) !== expected.photoSha256) {
      throw new Error(`The backup photo checksum failed for ${expected.title}.`);
    }
    const pictures = (source.pictures || []).map((picture) => {
      return { ...picture, data: asBuffer(picture.data, expected.title) };
    });
    const record = {
      ...source,
      photoData,
      pictures,
      createdAt: new Date(source.createdAt),
      updatedAt: new Date(source.updatedAt),
    };
    delete record._id;
    const story = new SuccessStory({ ...record, _id: expected.id });
    return { ...expected, document: story };
  });
};

const sameStory = (left, right) => {
  const leftPictures = (left.pictures || []).map((picture) => ({
    alt: picture.alt || '',
    width: picture.width,
    height: picture.height,
    sha256: sha256(Buffer.from(picture.data || [])),
  }));
  const rightPictures = (right.pictures || []).map((picture) => ({
    alt: picture.alt || '',
    width: picture.width,
    height: picture.height,
    sha256: sha256(Buffer.from(picture.data || [])),
  }));
  return left.title === right.title
    && left.description === right.description
    && left.published === right.published
    && left.withoutPhoto === right.withoutPhoto
    && left.photoAlt === right.photoAlt
    && left.photoWidth === right.photoWidth
    && left.photoHeight === right.photoHeight
    && sha256(Buffer.from(left.photoData || [])) === sha256(Buffer.from(right.photoData || []))
    && JSON.stringify(leftPictures) === JSON.stringify(rightPictures);
};

const readExistingStories = async (targetStories, session) => {
  const existing = [];
  for (const story of targetStories) {
    const query = SuccessStory.findById(story.id).select('+photoData +pictures.data');
    if (session) query.session(session);
    const record = await query;
    if (record && !sameStory(record, story.document)) {
      throw new Error(`A story with the ID ${story.id} exists but differs from the verified backup; no overwrite performed.`);
    }
    if (record) existing.push(story.id);
  }
  return existing;
};

const verifyPublicStories = async (targetStories) => {
  const response = await fetch(new URL('/api/success-stories', config.productionMediaOrigin), {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Public success-stories check failed (HTTP ${response.status}).`);
  const stories = await response.json();

  for (const target of targetStories) {
    const story = stories.find((item) => item.id === target.id);
    if (!story?.photo) throw new Error(`The public story is not available after restore: ${target.title}.`);
    const photoResponse = await fetch(new URL(story.photo, config.productionMediaOrigin), {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!photoResponse.ok
      || sha256(Buffer.from(await photoResponse.arrayBuffer())) !== target.photoSha256) {
      throw new Error(`The public cover photo failed verification for ${target.title}.`);
    }
  }
};

const main = async () => {
  fetchBackupBranch();
  const targetStories = readStories();
  for (const target of targetStories) await target.document.validate();
  if (verifyBackupOnly) {
    console.log(JSON.stringify({
      sourceCommit: backupCommit.slice(0, 7),
      stories: targetStories.map(({ id, title, photoSha256 }) => ({ id, title, photoSha256 })),
      backupImagesVerified: true,
    }, null, 2));
    return;
  }
  if (getMongoDatabaseName(config.mongoUri) !== 'pineneedledesigns') {
    throw new Error('Refusing to restore: the configured MongoDB database is not pineneedledesigns.');
  }

  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 15000,
    autoIndex: false,
    autoCreate: false,
  });
  try {
    const alreadyPresent = await readExistingStories(targetStories);
    const missing = targetStories.filter((story) => !alreadyPresent.includes(story.id));
    console.log(JSON.stringify({
      sourceCommit: backupCommit.slice(0, 7),
      sourceSnapshot: backupFile,
      targetStories: targetStories.map(({ id, title }) => ({ id, title })),
      alreadyPresent,
      toInsert: missing.map(({ id, title }) => ({ id, title })),
      mode: applyChanges ? 'apply' : 'preview',
    }));

    if (!applyChanges) {
      if (!missing.length) await verifyPublicStories(targetStories);
      return;
    }
    if (!missing.length) {
      await verifyPublicStories(targetStories);
      console.log('The two success stories were already present and their images are verified.');
      return;
    }

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const nowPresent = await readExistingStories(targetStories, session);
        const stillMissing = missing.filter((story) => !nowPresent.includes(story.id));
        if (stillMissing.length) {
          await SuccessStory.collection.insertMany(
            stillMissing.map(({ document }) => document.toObject({ depopulate: true })),
            { ordered: true, session },
          );
        }
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    } finally {
      await session.endSession();
    }

    await verifyPublicStories(targetStories);
    console.log('The two missing success stories and their images were restored and verified.');
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(`Dec. 23 success-story restore failed: ${error.message}`);
  process.exitCode = 1;
});
