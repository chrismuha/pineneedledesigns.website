import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, getMongoDatabaseName } from '../backend/src/config/index.js';
import { Collection } from '../backend/src/models/Collection.js';
import { Product } from '../backend/src/models/Product.js';
import { StoreSettings } from '../backend/src/models/StoreSettings.js';
import { Subcollection } from '../backend/src/models/Subcollection.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mongoose = createRequire(path.join(rootDir, 'backend/package.json'))('mongoose');
const backupRef = 'origin/daily-backups';
const backupRoot = 'backups/pineneedledesigns.website';
const backupCommit = '2b58568cdbe48d2c9569b123247aa288467fff44';
const currentBaselineCommit = '5c38e4feb98fd83f76b83f28c767793d364d2604';
const expectedBackupCompletedAt = '20261223T120717073531Z';
const applyChanges = process.argv.includes('--apply');
const verifyBackupOnly = process.argv.includes('--verify-backup-only');
const backupPath = (commit, name) => `${commit}:${backupRoot}/${name}`;
const gitText = (spec) => execFileSync('git', ['show', spec], {
  cwd: rootDir,
  encoding: 'utf8',
});
const gitBytes = (spec) => execFileSync('git', ['show', spec], {
  cwd: rootDir,
  maxBuffer: 150 * 1024 * 1024,
});
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const models = [
  { key: 'collections', Model: Collection },
  { key: 'subcollections', Model: Subcollection },
  { key: 'products', Model: Product },
  { key: 'storesettings', Model: StoreSettings },
];

const fetchBackupBranch = () => {
  execFileSync('git', [
    'fetch',
    '--no-tags',
    'origin',
    'refs/heads/daily-backups:refs/remotes/origin/daily-backups',
  ], { cwd: rootDir, stdio: 'inherit' });
  execFileSync('git', ['merge-base', '--is-ancestor', backupCommit, backupRef], { cwd: rootDir });
  execFileSync('git', ['merge-base', '--is-ancestor', currentBaselineCommit, backupRef], { cwd: rootDir });
};

const readSnapshot = () => {
  const catalog = JSON.parse(gitText(backupPath(backupCommit, 'latest-catalog.json')));
  const status = JSON.parse(gitText(backupPath(backupCommit, 'backup-status.json')));
  const baseline = JSON.parse(gitText(backupPath(currentBaselineCommit, 'latest-catalog.json')));
  const baselineStatus = JSON.parse(gitText(backupPath(currentBaselineCommit, 'backup-status.json')));

  if (status.completedAt !== expectedBackupCompletedAt
    || !Array.isArray(status.missingFiles)
    || status.missingFiles.length
    || Object.keys(status.files || {}).length !== status.filesBackedUp) {
    throw new Error('The pinned Dec. 23 backup is incomplete or has unexpected metadata.');
  }
  if (!Array.isArray(catalog.products) || catalog.products.length !== 65
    || catalog.collections?.length !== 30
    || catalog.subcollections?.length !== 27
    || catalog.storesettings?.length !== 1) {
    throw new Error('The pinned Dec. 23 catalog counts do not match the verified snapshot.');
  }
  if (!baselineStatus.completedAt || baseline.products?.length !== 32
    || baseline.collections?.length !== 26
    || baseline.subcollections?.length !== 22) {
    throw new Error('The current-state baseline backup is missing or has unexpected counts.');
  }
  return { catalog, status, baseline };
};

const idString = (value, label) => {
  if (!mongoose.isObjectIdOrHexString(value)) throw new Error(`Invalid ObjectId in ${label}.`);
  return String(value);
};

const validateSnapshot = async (catalog) => {
  const unique = (values, label) => {
    if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label} in Dec. 23 snapshot.`);
  };
  unique(catalog.collections.map((record) => idString(record._id, 'collections')), 'collection IDs');
  unique(catalog.subcollections.map((record) => idString(record._id, 'subcollections')), 'subcollection IDs');
  unique(catalog.products.map((record) => idString(record._id, 'products')), 'product IDs');
  const collectionIds = new Set(catalog.collections.map((record) => String(record._id)));
  const subcollectionIds = new Set(catalog.subcollections.map((record) => String(record._id)));
  const productIds = new Set(catalog.products.map((record) => String(record._id)));
  const subcollectionsById = new Map(catalog.subcollections.map((record) => [String(record._id), record]));
  unique(catalog.collections.map((record) => record.slug), 'collection slugs');
  unique(catalog.subcollections.map((record) => `${record.collectionId}:${record.slug}`), 'subcollection slugs');
  unique(catalog.subcollections.map((record) => `${record.collectionId}:${record.name}`), 'subcollection names');
  unique(catalog.products.filter((record) => typeof record.legacyId === 'number').map((record) => record.legacyId), 'legacy product IDs');
  unique(catalog.storesettings.map((record) => record.key), 'store setting keys');

  for (const subcollection of catalog.subcollections) {
    if (!collectionIds.has(idString(subcollection.collectionId, `subcollection ${subcollection.name}`))) {
      throw new Error(`The snapshot has a subcollection with no parent collection: ${subcollection.name}.`);
    }
  }
  for (const product of catalog.products) {
    if (!collectionIds.has(idString(product.collectionId, `product ${product.name}`))) {
      throw new Error(`The snapshot has a product with no parent collection: ${product.name}.`);
    }
    if (product.subCollectionId && !subcollectionIds.has(idString(product.subCollectionId, `product ${product.name}`))) {
      throw new Error(`The snapshot has a product with no parent subcollection: ${product.name}.`);
    }
    if (product.subCollectionId
      && String(subcollectionsById.get(String(product.subCollectionId)).collectionId) !== String(product.collectionId)) {
      throw new Error(`The snapshot has a product assigned to a subcollection under a different collection: ${product.name}.`);
    }
    for (const assignment of product.additionalCollections || []) {
      if (!collectionIds.has(idString(assignment.collectionId, `product ${product.name}`))) {
        throw new Error(`The snapshot has an invalid additional collection for ${product.name}.`);
      }
      if (assignment.subCollectionId && !subcollectionIds.has(idString(assignment.subCollectionId, `product ${product.name}`))) {
        throw new Error(`The snapshot has an invalid additional subcollection for ${product.name}.`);
      }
      if (assignment.subCollectionId
        && String(subcollectionsById.get(String(assignment.subCollectionId)).collectionId) !== String(assignment.collectionId)) {
        throw new Error(`The snapshot has an additional subcollection under the wrong collection for ${product.name}.`);
      }
    }
  }
  for (const settings of catalog.storesettings) {
    for (const productId of settings.newArrivals?.productIds || []) {
      if (!productIds.has(idString(productId, 'store settings'))) {
        throw new Error('Store settings refer to a product not present in the Dec. 23 snapshot.');
      }
    }
  }

  for (const { key, Model } of models) {
    for (const record of catalog[key]) {
      await new Model(record).validate();
    }
  }
};

const mediaPathsFrom = (catalog) => {
  const urls = new Set();
  for (const product of catalog.products) {
    for (const field of ['photos', 'videos', 'videoPosters']) {
      for (const url of product[field] || []) urls.add(url);
    }
  }
  for (const collection of catalog.collections) {
    if (collection.cardImage) urls.add(collection.cardImage);
  }

  return [...urls].map((url) => {
    if (typeof url !== 'string' || !url.startsWith('/uploads/')) {
      throw new Error(`The Dec. 23 catalog contains an unsupported media URL: ${url}`);
    }
    const parsed = new URL(url, 'https://local.invalid');
    if (parsed.origin !== 'https://local.invalid' || parsed.search || parsed.hash) {
      throw new Error(`The Dec. 23 catalog contains an unsafe media URL: ${url}`);
    }
    let relative;
    try {
      relative = decodeURIComponent(parsed.pathname.slice(1));
    } catch {
      throw new Error(`The Dec. 23 catalog contains an invalid encoded media URL: ${url}`);
    }
    if (!relative.startsWith('uploads/')
      || relative.split('/').some((part) => !part || part === '.' || part === '..' || part.includes('\\'))) {
      throw new Error(`The Dec. 23 catalog contains an unsafe media path: ${url}`);
    }
    return { url, relative };
  });
};

const prepareDocuments = (catalog) => {
  const objectId = (value, label) => new mongoose.Types.ObjectId(idString(value, label));
  const date = (value, label) => {
    const parsed = new Date(value);
    if (!value || Number.isNaN(parsed.getTime())) throw new Error(`Invalid date in ${label}.`);
    return parsed;
  };
  const common = (record, label) => ({
    ...record,
    _id: objectId(record._id, label),
    createdAt: date(record.createdAt, label),
    updatedAt: date(record.updatedAt, label),
  });

  return {
    collections: catalog.collections.map((record) => common(record, `collection ${record.name}`)),
    subcollections: catalog.subcollections.map((record) => ({
      ...common(record, `subcollection ${record.name}`),
      collectionId: objectId(record.collectionId, `subcollection ${record.name}`),
    })),
    products: catalog.products.map((record) => ({
      ...common(record, `product ${record.name}`),
      collectionId: objectId(record.collectionId, `product ${record.name}`),
      subCollectionId: record.subCollectionId ? objectId(record.subCollectionId, `product ${record.name}`) : null,
      additionalCollections: (record.additionalCollections || []).map((assignment) => ({
        ...assignment,
        collectionId: objectId(assignment.collectionId, `product ${record.name}`),
        subCollectionId: assignment.subCollectionId
          ? objectId(assignment.subCollectionId, `product ${record.name}`)
          : null,
      })),
    })),
    storesettings: catalog.storesettings.map((record) => ({
      ...common(record, `store setting ${record.key}`),
      newArrivals: record.newArrivals ? {
        ...record.newArrivals,
        productIds: (record.newArrivals.productIds || []).map((id) => objectId(id, 'new-arrivals settings')),
      } : record.newArrivals,
    })),
  };
};

const toPortable = (value) => {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return value.toHexString();
  if (Array.isArray(value)) return value.map(toPortable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, toPortable(value[key])]));
  }
  return value;
};

const compareIdentity = (live, baseline, key, getLabel) => {
  const baselineById = new Map((baseline[key] || []).map((record) => [String(record._id), record]));
  if (live.length !== baselineById.size) throw new Error(`Current ${key} count differs from the pre-restore backup.`);
  for (const record of live) {
    const prior = baselineById.get(String(record._id));
    if (!prior || getLabel(record) !== getLabel(prior)) {
      throw new Error(`Current ${key} records differ from the Dec. 24 pre-repair backup.`);
    }
  }
};

const snapshotCurrentData = async (baseline) => {
  const current = {};
  for (const { key, Model } of models) {
    current[key] = await Model.collection.find({}).toArray();
  }

  compareIdentity(current.products, baseline, 'products', (record) => record.name);
  compareIdentity(current.collections, baseline, 'collections', (record) => `${record.name}|${record.slug}`);
  compareIdentity(current.subcollections, baseline, 'subcollections', (record) => `${record.name}|${record.collectionId}`);
  compareIdentity(current.storesettings, baseline, 'storesettings', (record) => record.key);
  return current;
};

const verifyBackupMedia = (media, status) => media.map((item) => {
  const entry = status.files?.[item.relative];
  if (!entry || !/^[a-f0-9]{64}$/i.test(entry.sha256) || !Number.isInteger(entry.bytes)) {
    throw new Error(`The backup has no verified checksum for ${item.url}.`);
  }
  const bytes = gitBytes(`${backupCommit}:${backupRoot}/site/${item.relative}`);
  if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) {
    throw new Error(`The backed-up media checksum failed for ${item.url}.`);
  }
  return { ...item, entry };
});

const inspectLocalMedia = async (backupFiles) => {
  const files = [];
  for (const item of backupFiles) {
    const destination = path.resolve(config.uploadsDir, item.relative.slice('uploads/'.length));
    if (!destination.startsWith(`${path.resolve(config.uploadsDir)}${path.sep}`)) {
      throw new Error(`Unsafe media destination: ${item.url}`);
    }
    try {
      const stat = await fs.lstat(destination);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Media destination is not a regular file: ${destination}`);
      if (sha256(await fs.readFile(destination)) !== item.entry.sha256) {
        throw new Error(`Existing media differs from the Dec. 23 backup; refusing to overwrite ${item.url}.`);
      }
      files.push({ ...item, destination, exists: true });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      files.push({ ...item, destination, exists: false });
    }
  }
  return files;
};

const saveSafetySnapshot = async (current) => {
  const directory = path.join(os.homedir(), '.local', 'backups', 'pineneedledesigns');
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.chmod(directory, 0o700);
  const file = path.join(directory, `catalog-before-dec23-restore-${new Date().toISOString().replaceAll(':', '-')}.json`);
  const document = {
    createdAt: new Date().toISOString(),
    database: getMongoDatabaseName(config.mongoUri),
    sourceBackupCommit: backupCommit,
    collections: Object.fromEntries(Object.entries(current).map(([key, records]) => [key, toPortable(records)])),
  };
  await fs.writeFile(file, `${JSON.stringify(document, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return file;
};

const restoreMedia = async (files) => {
  await fs.mkdir(config.uploadsDir, { recursive: true });
  for (const file of files) {
    if (file.exists) continue;
    const bytes = gitBytes(`${backupCommit}:${backupRoot}/site/${file.relative}`);
    if (bytes.length !== file.entry.bytes || sha256(bytes) !== file.entry.sha256) {
      throw new Error(`Media source changed during restore: ${file.url}`);
    }
    await fs.mkdir(path.dirname(file.destination), { recursive: true });
    const temporary = `${file.destination}.dec23-${process.pid}.tmp`;
    try {
      await fs.writeFile(temporary, bytes, { flag: 'wx', mode: 0o644 });
      await fs.link(temporary, file.destination);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat = await fs.lstat(file.destination);
      if (!stat.isFile() || stat.isSymbolicLink()
        || sha256(await fs.readFile(file.destination)) !== file.entry.sha256) {
        throw new Error(`A conflicting file appeared at ${file.url}; refusing to overwrite it.`);
      }
    } finally {
      await fs.rm(temporary, { force: true });
    }
  }
};

const verifyPublicMedia = async (files) => {
  const queue = [...files];
  const failures = [];
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      const url = new URL(file.url, config.productionMediaOrigin);
      url.searchParams.set('dec23-restore-check', String(Date.now()));
      try {
        const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
        if (!response.ok || sha256(Buffer.from(await response.arrayBuffer())) !== file.entry.sha256) {
          failures.push(`${file.url} (HTTP ${response.status})`);
        }
      } catch (error) {
        failures.push(`${file.url} (${error.message})`);
      }
    }
  }));
  if (failures.length) {
    throw new Error(`Public media verification failed: ${failures.slice(0, 5).join(', ')}`);
  }
};

const replaceCatalog = async (documents, baseline) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const current = {};
      for (const { key, Model } of models) {
        current[key] = await Model.collection.find({}, { session }).toArray();
      }
      compareIdentity(current.products, baseline, 'products', (record) => record.name);
      compareIdentity(current.collections, baseline, 'collections', (record) => `${record.name}|${record.slug}`);
      compareIdentity(current.subcollections, baseline, 'subcollections', (record) => `${record.name}|${record.collectionId}`);
      compareIdentity(current.storesettings, baseline, 'storesettings', (record) => record.key);

      for (const { key, Model } of [...models].reverse()) {
        await Model.collection.deleteMany({}, { session });
      }
      for (const { key, Model } of models) {
        await Model.collection.insertMany(documents[key], { ordered: true, session });
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
  } finally {
    await session.endSession();
  }
};

const fetchCatalogWithRetry = async () => {
  const url = new URL('/api/storefront/catalog', config.productionMediaOrigin);
  let lastError;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (response.ok) return response.json();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * (attempt + 1), 5000)));
  }
  throw new Error(`Public catalog did not recover after PM2 reload: ${lastError?.message || 'unknown error'}`);
};

const verifyRestoredCatalog = async (documents) => {
  const counts = {};
  for (const { key, Model } of models) counts[key] = await Model.collection.countDocuments({});
  for (const { key } of models) {
    if (counts[key] !== documents[key].length) {
      throw new Error(`Database verification failed for ${key}: found ${counts[key]}, expected ${documents[key].length}.`);
    }
  }

  const catalog = await fetchCatalogWithRetry();
  const products = (catalog.collectionPages || []).flatMap((collection) => collection.products || []);
  const staleImages = products.flatMap((product) => product.images || [])
    .filter((url) => !String(url).startsWith('/uploads/'));
  if (staleImages.length) throw new Error(`The public catalog still contains ${staleImages.length} non-upload image URLs.`);
  return { counts, publicProductEntries: products.length };
};

const main = async () => {
  fetchBackupBranch();
  const { catalog, status, baseline } = readSnapshot();
  await validateSnapshot(catalog);
  const media = mediaPathsFrom(catalog);
  const documents = prepareDocuments(catalog);
  const backupMedia = verifyBackupMedia(media, status);
  if (verifyBackupOnly) {
    console.log(JSON.stringify({
      backupCompletedAt: status.completedAt,
      sourceCommit: backupCommit.slice(0, 7),
      products: documents.products.length,
      collections: documents.collections.length,
      subcollections: documents.subcollections.length,
      referencedMedia: backupMedia.length,
      backupFilesVerified: true,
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
    const current = await snapshotCurrentData(baseline);
    const files = await inspectLocalMedia(backupMedia);
    const filesToRestore = files.filter((file) => !file.exists);
    const totalBytes = filesToRestore.reduce((sum, file) => sum + file.entry.bytes, 0);
    console.log(JSON.stringify({
      backupCompletedAt: status.completedAt,
      sourceCommit: backupCommit.slice(0, 7),
      targetCounts: Object.fromEntries(models.map(({ key }) => [key, documents[key].length])),
      referencedMedia: files.length,
      filesToRestore: filesToRestore.length,
      bytesToRestore: totalBytes,
      nonCatalogCollections: 'untouched',
      mode: applyChanges ? 'apply' : 'preview',
    }));

    if (!applyChanges) return;

    const safetySnapshot = await saveSafetySnapshot(current);
    console.log(`Current catalog safety snapshot saved to ${safetySnapshot}`);
    await restoreMedia(filesToRestore);
    await verifyPublicMedia(files);
    await replaceCatalog(documents, baseline);
    execFileSync('pm2', ['reload', 'server', '--update-env'], {
      cwd: rootDir,
      stdio: 'inherit',
      timeout: 60000,
    });
    const verification = await verifyRestoredCatalog(documents);
    console.log(JSON.stringify({ restored: true, ...verification }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(`Dec. 23 catalog restore failed: ${error.message}`);
  process.exitCode = 1;
});
