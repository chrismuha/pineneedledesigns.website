import {
  auditedCatalogCreate, auditedCatalogUpdate, auditedRemoval, catalogRemovalTarget, catalogSnapshot,
} from '../services/catalogAudit.js';
import { Collection } from '../models/Collection.js';
import { Product } from '../models/Product.js';
import { Subcollection } from '../models/Subcollection.js';
import { slugify } from '../utils/slug.js';
import { invalidateStorefrontCatalog } from '../services/storefrontCatalog.js';

const createUniqueSubcollectionSlug = async (collectionId, name, excludeId = null) => {
  const base = slugify(name) || 'subcollection';
  let slug = base;
  let counter = 1;

  while (true) {
    const query = { collectionId, slug };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }

    const existing = await Subcollection.findOne(query).select('_id');
    if (!existing) {
      return slug;
    }

    counter += 1;
    slug = `${base}-${counter}`;
  }
};

const getCollectionOr404 = async (collectionId, res) => {
  const collection = await Collection.findById(collectionId);
  if (!collection) {
    res.status(404).json({ error: 'Collection not found.' });
    return null;
  }
  return collection;
};

export const listSubcollections = async (req, res) => {
  const collection = await getCollectionOr404(req.params.collectionId, res);
  if (!collection) return;

  const subcollections = await Subcollection.find({ collectionId: collection._id })
    .sort({ sortOrder: 1, name: 1 })
    .lean();

  res.json(subcollections);
};

export const createSubcollection = async (req, res) => {
  try {
    const collection = await getCollectionOr404(req.params.collectionId, res);
    if (!collection) return;

    const name = String(req.body?.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Filter/sub-collection name is required.' });
    }

    const maxSort = await Subcollection.findOne({ collectionId: collection._id })
      .sort({ sortOrder: -1 })
      .select('sortOrder');
    const slug = await createUniqueSubcollectionSlug(collection._id, name);

    const subcollection = await auditedCatalogCreate('subcollections', Subcollection, {
      collectionId: collection._id,
      name,
      slug,
      sortOrder: (maxSort?.sortOrder ?? -1) + 1,
    }, 'Subcollection created');

    invalidateStorefrontCatalog('subcollection created');
    res.status(201).json(subcollection);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'A filter/sub-collection with that name already exists in this collection.' });
    }
    console.error('Failed to create subcollection:', err);
    return res.status(500).json({ error: 'Failed to create filter/sub-collection.' });
  }
};

export const updateSubcollection = async (req, res) => {
  try {
    const collection = await getCollectionOr404(req.params.collectionId, res);
    if (!collection) return;

    const subcollection = await Subcollection.findOne({
      _id: req.params.subcollectionId,
      collectionId: collection._id,
    });

    if (!subcollection) {
      return res.status(404).json({ error: 'Filter/sub-collection not found.' });
    }

    if (req.body?.hidden !== undefined && typeof req.body.hidden !== 'boolean') {
      return res.status(400).json({ error: 'Website visibility must be true or false.' });
    }
    if (req.body?.name === undefined && req.body?.hidden === undefined) {
      return res.status(400).json({ error: 'Sub-collection name or website visibility is required.' });
    }
    const before = catalogSnapshot(subcollection);
    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'Filter/sub-collection name is required.' });
      subcollection.name = name;
      subcollection.slug = await createUniqueSubcollectionSlug(collection._id, name, subcollection._id);
    }
    if (req.body?.hidden !== undefined) subcollection.hidden = req.body.hidden;
    await auditedCatalogUpdate('subcollections', subcollection, before, 'Subcollection updated');

    invalidateStorefrontCatalog('subcollection updated');
    res.json(subcollection);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'A filter/sub-collection with that name already exists in this collection.' });
    }
    console.error('Failed to update subcollection:', err);
    return res.status(500).json({ error: 'Failed to update filter/sub-collection.' });
  }
};

export const deleteSubcollection = async (req, res) => {
  const collection = await getCollectionOr404(req.params.collectionId, res);
  if (!collection) return;

  const subcollection = await Subcollection.findOne({
    _id: req.params.subcollectionId,
    collectionId: collection._id,
  });

  if (!subcollection) {
    return res.status(404).json({ error: 'Filter/sub-collection not found.' });
  }

  const placement = { collectionId: collection._id, subCollectionId: subcollection._id };
  const additional = { additionalCollections: { $elemMatch: placement } };
  const affected = await Product.find({ $or: [placement, additional] })
    .select('name collectionId subCollectionId additionalCollections').lean();
  const matchesPlacement = (entry) => String(entry.collectionId) === String(placement.collectionId)
    && String(entry.subCollectionId) === String(placement.subCollectionId);
  const retainedProducts = affected.map((product) => {
    const changes = {};
    if (matchesPlacement(product)) changes.subCollectionId = { before: String(placement.subCollectionId) };
    if (product.additionalCollections?.some(matchesPlacement)) {
      const { additionalCollections: before } = catalogSnapshot(product);
      changes.additionalCollections = {
        before,
        after: before.map((entry) => matchesPlacement(entry) ? { ...entry, subCollectionId: null } : entry),
      };
    }
    return { productId: String(product._id), name: product.name, changes };
  });
  await auditedRemoval({
    targets: [catalogRemovalTarget('subcollections', subcollection)],
    reason: 'Subcollection deleted; products retained',
    changes: { retainedProducts },
  }, async () => {
    await subcollection.deleteOne();
    await Product.updateMany(placement, { $unset: { subCollectionId: '' } });
    await Product.updateMany(additional, { $set: { 'additionalCollections.$[placement].subCollectionId': null } }, {
      arrayFilters: [{ 'placement.collectionId': placement.collectionId, 'placement.subCollectionId': placement.subCollectionId }],
    });
  });

  invalidateStorefrontCatalog('subcollection deleted');
  res.json({ success: true });
};
