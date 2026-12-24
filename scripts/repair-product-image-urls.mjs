import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../backend/src/config/index.js';
import { Product } from '../backend/src/models/Product.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mongoose = createRequire(path.join(rootDir, 'backend/package.json'))('mongoose');
const backupBranch = 'origin/daily-backups';
const backupRoot = 'backups/pineneedledesigns.website';
const backupCommit = `${backupBranch}:${backupRoot}/latest-catalog.json`;
const backupStatusCommit = `${backupBranch}:${backupRoot}/backup-status.json`;
const provenanceCommit = `${backupBranch}:${backupRoot}/MEDIA-PROVENANCE.md`;
const cleanupManifestCommit = `${backupBranch}:${backupRoot}/media-cleanup/2026-11-07/manifest.json`;
const historicalMediaRevision = 'ac58835^';
const lipstickSweatshirtName = 'On a Bad Day there’s Always Lipstick Blinged Out Sweatshirt';
const applyChanges = process.argv.includes('--apply');
const mediaUrlPattern = /^\/uploads\/[a-z0-9][a-z0-9.-]*$/i;
const sourceUrlPattern = /^\/images\/[a-z0-9][a-z0-9./_-]*$/i;

const gitText = (spec) => execFileSync('git', ['show', spec], {
  cwd: rootDir,
  encoding: 'utf8',
});

const gitBytes = (spec) => execFileSync('git', ['show', spec], {
  cwd: rootDir,
  maxBuffer: 64 * 1024 * 1024,
});

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const asStringArray = (value) => Array.isArray(value) ? value.map(String) : [];
const sameArray = (left, right) => JSON.stringify(asStringArray(left)) === JSON.stringify(asStringArray(right));

const parseCurrentMedia = (text) => {
  const mediaByProduct = new Map();
  const rowPattern = /^\|\s*(.*?)\s*\|\s*Photo (\d+)\s*\|[^|]*\|\s*`(\/uploads\/[^`]+)`\s*\|\s*`([a-f0-9]{64})`\s*\|/i;

  for (const line of text.split(/\r?\n/)) {
    const match = line.match(rowPattern);
    if (!match) continue;

    const [, name, number, url, hash] = match;
    const slot = Number(number);
    if (!mediaUrlPattern.test(url)) throw new Error(`Unsafe media URL for ${name}.`);

    const slots = mediaByProduct.get(name) || new Map();
    const existing = slots.get(slot);
    if (existing && (existing.url !== url || existing.hash !== hash)) {
      throw new Error(`Conflicting media provenance for ${name}, photo ${slot}.`);
    }
    slots.set(slot, { url, hash });
    mediaByProduct.set(name, slots);
  }

  return mediaByProduct;
};

const readBackup = () => {
  const status = JSON.parse(gitText(backupStatusCommit));
  const catalog = JSON.parse(gitText(backupCommit));
  if (!status.completedAt || status.missingFiles?.length) {
    throw new Error('The daily-backups branch does not contain a complete production backup.');
  }
  if (!Array.isArray(catalog.products) || !catalog.products.length) {
    throw new Error('The daily-backups catalog has no products to validate.');
  }
  return { status, catalog };
};

const assertSourcePath = (url) => {
  if (!sourceUrlPattern.test(url) || url.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error(`Unsafe historical image URL: ${url}`);
  }
};

const sourceForPhoto = (product, photoIndex, cleanup, productsByName) => {
  if (product.name !== lipstickSweatshirtName) return product.photos[photoIndex];

  if (!cleanup || !sameArray(product.photos, cleanup.expected?.photos)) {
    throw new Error('The Lipstick sweatshirt differs from its documented pre-recovery gallery.');
  }
  const sourceProduct = productsByName.get('On a Bad Day there’s Always Lipstick Blinged Out T-Shirt');
  if (!sourceProduct?.photos?.[0]) {
    throw new Error('The verified T-shirt source photo is unavailable.');
  }
  return sourceProduct.photos[0];
};

const buildRepairPlan = (products, backupCatalog, mediaByProduct, cleanupManifest) => {
  const backupById = new Map((backupCatalog.products || []).map((product) => [String(product._id), product]));
  const productsByName = new Map();
  for (const product of products) {
    if (productsByName.has(product.name)) throw new Error(`Duplicate product name in MongoDB: ${product.name}`);
    productsByName.set(product.name, product);

    const backup = backupById.get(String(product._id));
    if (!backup || backup.name !== product.name || !sameArray(product.photos, backup.photos)) {
      throw new Error(`The live product ${product.name} differs from the verified backup; no changes made.`);
    }
  }
  if (backupById.size !== products.length) {
    throw new Error('The live product count differs from the verified backup; no changes made.');
  }

  const cleanupByName = new Map((cleanupManifest.products || []).map((product) => [product.name, product]));
  const files = new Map();
  const plan = [];

  for (const product of products) {
    const slots = mediaByProduct.get(product.name);
    if (!slots?.size) throw new Error(`No current media provenance found for ${product.name}.`);

    const expected = [...slots.entries()].sort(([left], [right]) => left - right);
    expected.forEach(([number], index) => {
      if (number !== index + 1) throw new Error(`Non-sequential photo numbers for ${product.name}.`);
    });

    const cleanup = cleanupByName.get(product.name);
    const urls = expected.map(([, item]) => item.url);
    if (cleanup) {
      if (!sameArray(urls, cleanup.set?.photos)) {
        throw new Error(`The recovery manifest and current provenance differ for ${product.name}.`);
      }
    } else if (expected.length !== (product.photos || []).length) {
      throw new Error(`Unexpected photo count for ${product.name}; no changes made.`);
    }

    const oldPhotos = asStringArray(product.photos);
    if (!oldPhotos.length || oldPhotos.some((url) => !url.startsWith('/images/'))) {
      throw new Error(`Unexpected existing photo URL for ${product.name}; no changes made.`);
    }

    const sources = expected.map(([, item], index) => {
      const sourceUrl = sourceForPhoto(product, index, cleanup, productsByName);
      assertSourcePath(sourceUrl);
      const bytes = gitBytes(`${historicalMediaRevision}:docs${sourceUrl}`);
      if (sha256(bytes) !== item.hash) {
        throw new Error(`Historical image bytes do not match the verified checksum for ${item.url}.`);
      }

      const prior = files.get(item.url);
      if (prior && prior.hash !== item.hash) throw new Error(`Conflicting checksums for ${item.url}.`);
      files.set(item.url, { url: item.url, hash: item.hash, sourceUrl });
      return item.url;
    });

    plan.push({
      id: String(product._id),
      name: product.name,
      oldPhotos,
      photos: sources,
      updatedAt: product.updatedAt,
    });
  }

  return { files: [...files.values()], plan };
};

const ensureHistoricalCommit = () => {
  try {
    execFileSync('git', ['cat-file', '-e', `${historicalMediaRevision}^{commit}`], { cwd: rootDir });
  } catch {
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: rootDir,
      encoding: 'utf8',
    }).trim() === 'true';
    execFileSync('git', [
      'fetch',
      '--no-tags',
      ...(shallow ? ['--unshallow'] : []),
      'origin',
      'main',
    ], {
      cwd: rootDir,
      stdio: 'inherit',
    });
  }
};

const checkExistingFiles = async (files) => {
  for (const file of files) {
    const destination = path.join(config.uploadsDir, path.basename(file.url));
    try {
      const stat = await fs.lstat(destination);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error(`Media destination is not a regular file: ${destination}`);
      }
      if (sha256(await fs.readFile(destination)) !== file.hash) {
        throw new Error(`Existing media differs from its verified checksum: ${file.url}`);
      }
      file.exists = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      file.exists = false;
    }
  }
};

const restoreFiles = async (files) => {
  await fs.mkdir(config.uploadsDir, { recursive: true });

  for (const file of files) {
    if (file.exists) continue;
    const destination = path.join(config.uploadsDir, path.basename(file.url));
    const temporary = `${destination}.repair-${process.pid}.tmp`;
    const bytes = gitBytes(`${historicalMediaRevision}:docs${file.sourceUrl}`);
    if (sha256(bytes) !== file.hash) throw new Error(`Source checksum changed for ${file.url}.`);

    try {
      await fs.writeFile(temporary, bytes, { flag: 'wx', mode: 0o644 });
      await fs.rename(temporary, destination);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    if (sha256(await fs.readFile(destination)) !== file.hash) {
      throw new Error(`Restored media checksum mismatch for ${file.url}.`);
    }
  }
};

const verifyPublicFiles = async (files) => {
  const origin = config.productionMediaOrigin;
  const queue = [...files];
  const failures = [];

  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      const url = new URL(file.url, origin);
      url.searchParams.set('media-repair-check', String(Date.now()));
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) {
        failures.push(`${file.url} (HTTP ${response.status})`);
        continue;
      }
      if (sha256(Buffer.from(await response.arrayBuffer())) !== file.hash) {
        failures.push(`${file.url} (public checksum mismatch)`);
      }
    }
  }));

  if (failures.length) {
    throw new Error(`Public media verification failed: ${failures.slice(0, 5).join(', ')}`);
  }
};

const applyDatabaseChanges = async (plan) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const operations = plan.map((product) => ({
        updateOne: {
          filter: { _id: new mongoose.Types.ObjectId(product.id), photos: product.oldPhotos, updatedAt: product.updatedAt },
          update: { $set: { photos: product.photos, updatedAt: new Date() } },
        },
      }));
      const result = await mongoose.connection.db.collection('products').bulkWrite(operations, {
        ordered: true,
        session,
      });
      if (result.matchedCount !== plan.length) {
        throw new Error('A product changed during repair; transaction aborted.');
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } finally {
    await session.endSession();
  }
};

const verifyStorefrontCatalog = async (plan) => {
  const response = await fetch(new URL('/api/storefront/catalog', config.productionMediaOrigin), {
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Public catalog check failed (HTTP ${response.status}).`);
  const catalog = await response.json();
  const products = (catalog.collectionPages || []).flatMap((collection) => collection.products || []);

  for (const expected of plan) {
    const matches = products.filter((product) => product.catalogId === expected.id);
    if (!matches.length || matches.some((product) => !sameArray(product.images, expected.photos))) {
      throw new Error(`The public catalog did not return repaired images for ${expected.name}.`);
    }
  }
};

const main = async () => {
  execFileSync('git', ['fetch', '--no-tags', 'origin', 'refs/heads/daily-backups:refs/remotes/origin/daily-backups'], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  ensureHistoricalCommit();

  const { status, catalog } = readBackup();
  const mediaByProduct = parseCurrentMedia(gitText(provenanceCommit));
  const cleanupManifest = JSON.parse(gitText(cleanupManifestCommit));

  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 15000,
    autoIndex: false,
    autoCreate: false,
  });
  try {
    const products = await Product.find({}).lean();
    const { files, plan } = buildRepairPlan(products, catalog, mediaByProduct, cleanupManifest);
    await checkExistingFiles(files);
    const filesToRestore = files.filter((file) => !file.exists).length;
    console.log(JSON.stringify({
      backupCompletedAt: status.completedAt,
      products: plan.length,
      photos: plan.reduce((count, product) => count + product.photos.length, 0),
      uniqueFiles: files.length,
      filesToRestore,
      mode: applyChanges ? 'apply' : 'preview',
    }));

    if (!applyChanges) return;

    await restoreFiles(files);
    await verifyPublicFiles(files);
    await applyDatabaseChanges(plan);
    execFileSync('pm2', ['reload', 'server', '--update-env'], {
      cwd: rootDir,
      stdio: 'inherit',
      timeout: 60000,
    });
    await verifyStorefrontCatalog(plan);
    console.log('Product photo URLs repaired and verified.');
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(`Product image repair failed: ${error.message}`);
  process.exitCode = 1;
});
