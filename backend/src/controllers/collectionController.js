import { membershipQuery, referenceId } from '../utils/collectionMemberships.js';
import {
  auditedCatalogCreate, auditedCatalogUpdate, auditedRemoval, catalogRemovalTarget, catalogSnapshot, removeUploadedMedia,
} from '../services/catalogAudit.js';
import { Collection } from '../models/Collection.js';
import { Product } from '../models/Product.js';
import { Subcollection } from '../models/Subcollection.js';
import { createUniqueSlug } from '../utils/slug.js';
import { invalidateStorefrontCatalog } from '../services/storefrontCatalog.js';

export const listCollections = async (_req, res) => {
  const collections = await Collection.find().sort({ isSystem: 1, name: 1 }).lean();
  res.json(collections);
};

export const createCollection = async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Collection name is required.' });
    }

    const maxSort = await Collection.findOne({ isSystem: false }).sort({ sortOrder: -1 }).select('sortOrder');
    const slug = await createUniqueSlug(Collection, name);

    const collection = await auditedCatalogCreate('collections', Collection, {
      name,
      slug,
      sortOrder: (maxSort?.sortOrder ?? -1) + 1,
    }, 'Collection created');

    invalidateStorefrontCatalog('collection created');

    return res.status(201).json(collection);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'A collection with that name already exists.' });
    }
    console.error('Failed to create collection:', err);
    return res.status(500).json({ error: 'Failed to create collection.' });
  }
};

export const updateCollection = async (req, res) => {
  try {
    const collection = await Collection.findById(req.params.id);
    if (!collection) {
      return res.status(404).json({ error: 'Collection not found.' });
    }

    if (collection.isSystem) {
      return res.status(400).json({ error: 'System collections cannot be renamed.' });
    }

    if (req.body?.hidden !== undefined && typeof req.body.hidden !== 'boolean') {
      return res.status(400).json({ error: 'Website visibility must be true or false.' });
    }
    if (req.body?.name === undefined && req.body?.hidden === undefined) {
      return res.status(400).json({ error: 'Collection name or website visibility is required.' });
    }
    const before = catalogSnapshot(collection);
    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Collection name is required.' });
      collection.name = name;
      collection.slug = await createUniqueSlug(Collection, name, collection._id);
    }
    if (req.body?.hidden !== undefined) collection.hidden = req.body.hidden;
    await auditedCatalogUpdate('collections', collection, before, 'Collection updated');
    invalidateStorefrontCatalog('collection updated');

    res.json(collection);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'A collection with that name already exists.' });
    }
    console.error('Failed to update collection:', err);
    return res.status(500).json({ error: 'Failed to update collection.' });
  }
};

export const deleteCollection = async (req, res) => {
  const collection = await Collection.findById(req.params.id);
  if (!collection) {
    return res.status(404).json({ error: 'Collection not found.' });
  }

  if (collection.isSystem) {
    return res.status(400).json({ error: 'System collections cannot be deleted.' });
  }

  if (req.body?.confirmDelete !== true || req.body?.confirmName !== collection.name) {
    return res.status(400).json({
      error: 'Collection deletion must be confirmed with the exact collection name.',
    });
  }

  const assignedProducts = await Product.find(membershipQuery(collection._id)).lean();
  const products = assignedProducts.filter((product) => (
    referenceId(product.collectionId) === String(collection._id)
    && !(product.additionalCollections || []).some((entry) => referenceId(entry.collectionId) !== String(collection._id))
  ));
  if (products.length > 1) {
    return res.status(409).json({
      error: `This collection would permanently delete ${products.length} products. Bulk deletion is disabled; delete products individually before removing the collection.`,
    });
  }

  const retainedProducts = assignedProducts.filter((product) => !products.includes(product));
  const subcollections = await Subcollection.find({ collectionId: collection._id }).lean();
  const productIds = products.map((product) => product._id);
  const uploadedPhotos = products
    .flatMap((product) => product.photos || [])
    .filter((photo) => String(photo).startsWith('/uploads/'));

  await auditedRemoval({
    targets: [catalogRemovalTarget('collections', collection),
      ...products.map((product) => catalogRemovalTarget('products', product)),
      ...subcollections.map((item) => catalogRemovalTarget('subcollections', item))],
    reason: `Collection deleted; ${products.length} exclusive products deleted; ${retainedProducts.length} shared products retained`,
  }, async () => {
    // Detach first so a shared product never loses its other placements or stock.
    for (const product of retainedProducts) {
      const remaining = (product.additionalCollections || [])
        .filter((entry) => referenceId(entry.collectionId) !== String(collection._id));
      const update = { additionalCollections: remaining };
      if (referenceId(product.collectionId) === String(collection._id)) {
        const promoted = remaining.shift();
        update.collectionId = promoted.collectionId;
        update.subCollectionId = promoted.subCollectionId || null;
      }
      await auditedCatalogUpdate('products', { ...product, ...update }, catalogSnapshot(product),
        'Product placements updated during collection deletion',
        () => Product.updateOne({ _id: product._id }, { $set: update }));
    }
    await Product.deleteMany({ _id: { $in: productIds } });
    await Subcollection.deleteMany({ collectionId: collection._id });
    await collection.deleteOne();
  });
  invalidateStorefrontCatalog('collection deleted');

  const remainingPhotoReferences = new Set(
    (await Product.find({ photos: { $in: uploadedPhotos } }).select('photos').lean())
      .flatMap((product) => product.photos || []),
  );
  await Promise.all(uploadedPhotos
    .filter((photo) => !remainingPhotoReferences.has(photo))
    .map((photo) => removeUploadedMedia(photo, 'Collection deleted').catch((error) => {
      if (error?.code !== 'ENOENT') {
        console.error(`Failed to remove deleted product photo ${photo}:`, error);
      }
    })));

  res.json({ success: true, deletedProducts: products.length, retainedProducts: retainedProducts.length });
};
