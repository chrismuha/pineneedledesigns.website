import { membershipQuery, productMemberships, referenceId } from '../utils/collectionMemberships.js';
import {
  auditedCatalogCreate, auditedCatalogUpdate, auditedRemoval, catalogRemovalTarget, catalogSnapshot, removeUploadedMedia,
} from '../services/catalogAudit.js';
import { Collection } from '../models/Collection.js';
import { Product } from '../models/Product.js';
import { Subcollection } from '../models/Subcollection.js';
import { isValidObjectId, Types } from 'mongoose';
import { sortSizeOptions } from '../utils/sizeOptions.js';
import { queueVideoTranscode } from '../services/videoTranscoder.js';
import { invalidateStorefrontCatalog } from '../services/storefrontCatalog.js';

const COMFORT_COLORS = ['Pepper', 'Butter', 'Ivory', 'White', 'Natural White'];
const RESERVED_PROPERTIES = ['color', 'size', 'shirt size', 'sweatshirt size', 'shoe size', 'belt size', 'style', 'comfort colors'];

const validId = (value) => typeof value === 'string' && isValidObjectId(value);
const objectId = (value) => Types.ObjectId.createFromHexString(String(value));

const normalizeSubCollectionId = (value) => {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const id = String(value).trim();
  return id || null;
};

const resolveSubCollectionId = async (collectionId, subCollectionId, { requireWhenAvailable = false } = {}) => {
  const id = normalizeSubCollectionId(subCollectionId);
  const subcollectionCount = await Subcollection.countDocuments({ collectionId });

  if (subcollectionCount > 0 && requireWhenAvailable && !id) {
    return { id: null, error: 'A filter/sub-collection is required for this collection.' };
  }

  if (!id) {
    return { id: null, error: null };
  }
  if (!validId(id)) {
    return { id: null, error: 'The filter/sub-collection is invalid for this collection.' };
  }

  const subcollection = await Subcollection.findOne({
    _id: objectId(id),
    collectionId,
  }).select('_id');
  if (!subcollection) {
    return { id: null, error: 'The filter/sub-collection is invalid for this collection.' };
  }

  return { id: subcollection._id, error: null };
};

const resolveAdditionalCollections = async (value, primaryCollectionId, primarySubCollectionId) => {
  let entries = value;
  if (typeof entries === 'string') {
    try { entries = JSON.parse(entries); }
    catch { return { error: 'Additional collections must be a list.' }; }
  }
  if (!Array.isArray(entries) || entries.length > 50) {
    return { error: 'Choose up to 50 additional collection placements.' };
  }
  const assignments = [];
  const seen = new Set([`${referenceId(primaryCollectionId)}:${referenceId(primarySubCollectionId)}`]);
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !validId(entry.collectionId)
      || (entry.subCollectionId && !validId(entry.subCollectionId))) {
      return { error: 'An additional collection or sub-collection is invalid.' };
    }
    const collection = await Collection.findById(objectId(entry.collectionId));
    if (!collection || collection.isSystem) return { error: 'Choose an existing non-system additional collection.' };
    const result = await resolveSubCollectionId(collection._id, entry.subCollectionId);
    if (result.error) return result;
    const key = `${referenceId(collection._id)}:${referenceId(result.id)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    assignments.push({ collectionId: collection._id, subCollectionId: result.id });
  }
  return { assignments };
};

const normalizeCustomProperties = (properties) => {
  if (typeof properties === 'string') {
    try {
      return normalizeCustomProperties(JSON.parse(properties));
    } catch {
      return [];
    }
  }

  if (!Array.isArray(properties)) {
    return [];
  }

  return properties
    .map((property) => ({
      name: String(property?.name || '').trim(),
      required: Boolean(property?.required),
      options: Array.isArray(property?.options)
        ? property.options.map((option) => String(option || '').trim()).filter(Boolean)
          .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }))
        : [],
    }))
    .filter((property) => property.name && !RESERVED_PROPERTIES.includes(property.name.toLowerCase()))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' }));
};

const parseBooleanField = (value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value === 'true';
  return Boolean(value);
};

const normalizeShoeSizes = (value) => [...new Set(String(value || '')
  .split(',')
  .map((size) => size.trim())
  .filter((size) => size && size.length <= 80))]
  .sort((left, right) => {
    const leftPreset = /^(?:[6-9]|1[0-2])$/.test(left);
    const rightPreset = /^(?:[6-9]|1[0-2])$/.test(right);
    if (leftPreset && rightPreset) return Number(left) - Number(right);
    if (leftPreset) return -1;
    if (rightPreset) return 1;
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
  })
  .join(', ');

const normalizeBeltSizes = (value) => [...new Set(String(value || '')
  .split(',')
  .map((size) => size.trim())
  .filter((size) => size && size.length <= 80))]
  .sort((left, right) => {
    const namedOrder = ['small', 'medium', 'large', 'xl', '2xl', '3xl'];
    const leftNamed = namedOrder.indexOf(left.toLowerCase());
    const rightNamed = namedOrder.indexOf(right.toLowerCase());
    if (leftNamed !== -1 || rightNamed !== -1) {
      if (leftNamed === -1) return 1;
      if (rightNamed === -1) return -1;
      return leftNamed - rightNamed;
    }
    const leftNumber = /^\d+$/.test(left);
    const rightNumber = /^\d+$/.test(right);
    if (leftNumber && rightNumber) return Number(left) - Number(right);
    if (leftNumber) return -1;
    if (rightNumber) return 1;
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
  })
  .join(', ');

const normalizeColorName = (value) => (
  /^white\s*\(natural\)$/i.test(String(value).trim()) ? 'Natural White' : String(value).trim()
);

const normalizeColors = (value) => [...new Set(String(value || '')
  .split(',')
  .map(normalizeColorName)
  .filter(Boolean))]
  .join(', ');

const normalizeComfortColors = (value) => {
  let values = value;
  if (typeof values === 'string') {
    try {
      values = JSON.parse(values);
    } catch {
      values = values.split(',');
    }
  }
  if (!Array.isArray(values)) values = [];
  const normalized = [...new Set(values
    .map(normalizeColorName)
    .filter((color) => color && color.length <= 80))];
  const selected = new Set(normalized.map((color) => color.toLowerCase()));
  const presets = COMFORT_COLORS.filter((color) => selected.has(color.toLowerCase()));
  const presetNames = new Set(COMFORT_COLORS.map((color) => color.toLowerCase()));
  const custom = normalized
    .filter((color) => !presetNames.has(color.toLowerCase()))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));
  return [...presets, ...custom];
};

const normalizePhotos = (photos) => {
  if (typeof photos === 'string') {
    try {
      return normalizePhotos(JSON.parse(photos));
    } catch {
      return [];
    }
  }
  return Array.isArray(photos) ? photos.map((photo) => String(photo || '').trim()).filter(Boolean) : [];
};

const normalizeStringList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return normalizeStringList(parsed);
  } catch {}
  return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
};

const normalizePlaceholders = (value) => {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const normalizeSizePrices = (value) => {
  let prices = value;
  if (typeof prices === 'string') {
    try {
      prices = JSON.parse(prices);
    } catch {
      return {};
    }
  }
  if (prices instanceof Map) prices = Object.fromEntries(prices);
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) return {};

  return Object.entries(prices).reduce((normalized, [key, price]) => {
    const amount = Number(price);
    if (/^(?:shirt|sweatshirt|shoe|belt):.+$/.test(key) && Number.isFinite(amount) && amount >= 0) {
      normalized[key] = amount;
    }
    return normalized;
  }, {});
};

const parseRequestBody = (body) => ({
  ...body,
  freeShipping: parseBooleanField(body?.freeShipping),
  outOfStock: parseBooleanField(body?.outOfStock),
  hasBlingOptions: parseBooleanField(body?.hasBlingOptions),
  customProperties: normalizeCustomProperties(body?.customProperties),
  photos: body?.photos !== undefined ? normalizePhotos(body.photos) : undefined,
  meta: body?.meta !== undefined ? normalizeStringList(body.meta) : undefined,
  videos: body?.videos !== undefined ? normalizeStringList(body.videos) : undefined,
  videoPosters: body?.videoPosters !== undefined ? normalizeStringList(body.videoPosters) : undefined,
  bagTypes: body?.bagTypes !== undefined ? normalizeStringList(body.bagTypes) : undefined,
  filters: body?.filters !== undefined ? normalizeStringList(body.filters) : undefined,
  shoeTypes: body?.shoeTypes !== undefined ? normalizeStringList(body.shoeTypes) : undefined,
  comfortColors: body?.comfortColors !== undefined ? normalizeComfortColors(body.comfortColors) : undefined,
  sizePrices: body?.sizePrices !== undefined ? normalizeSizePrices(body.sizePrices) : undefined,
  optionPlaceholders: body?.optionPlaceholders !== undefined ? normalizePlaceholders(body.optionPlaceholders) : undefined,
  subCollectionId: body?.subCollectionId !== undefined
    ? normalizeSubCollectionId(body.subCollectionId)
    : undefined,
});

const validateProductPayload = (body, { requireAll = true } = {}) => {
  const errors = [];
  const name = String(body?.name || '').trim();
  const description = String(body?.description || '').trim();
  const collectionId = body?.collectionId;
  if (body?.hidden !== undefined && ![true, false, 'true', 'false'].includes(body.hidden)) errors.push('Website visibility must be true or false.');
  if (requireAll && !name) errors.push('Item name is required.');
  if (requireAll && !description) errors.push('Description is required.');
  if (requireAll && !collectionId) errors.push('Collection is required.');
  if (body?.price !== undefined && Number(body.price) < 0) errors.push('Price must be zero or greater.');
  if (body?.blingPrice !== undefined && body.blingPrice !== '' && Number(body.blingPrice) < 0) {
    errors.push('Price with bling must be zero or greater.');
  }
  if (body?.shippingCost !== undefined && Number(body.shippingCost) < 0) errors.push('Shipping cost must be zero or greater.');
  if (body?.noBlingPrice !== undefined && body.noBlingPrice !== '' && Number(body.noBlingPrice) < 0) {
    errors.push('Price without bling must be zero or greater.');
  }
  if (body?.hasBlingOptions && !String(body?.noBlingDescription || '').trim()) {
    errors.push('Description without Bling is required when the item has a No Bling style.');
  }
  if (body?.quantity !== undefined && (!Number.isInteger(Number(body.quantity)) || Number(body.quantity) < 0)) {
    errors.push('Quantity must be a whole number of zero or greater.');
  }
  const populatedSizeTypes = [
    ['Size', body?.size],
    ['Sweatshirt Size', body?.sweatshirtSize],
    ['Shoe Size', body?.shoeSize],
    ['Belt Size', body?.beltSize],
  ].filter(([, value]) => String(value || '').split(',').some((size) => size.trim()));
  if (populatedSizeTypes.length > 1) {
    errors.push(`Choose only one size type. Clear: ${populatedSizeTypes.slice(1).map(([label]) => label).join(', ')}.`);
  }

  return {
    errors,
    data: {
      name,
      description,
      collectionId,
      color: normalizeColors(body?.color),
      size: sortSizeOptions(String(body?.size || '').split(',').map((size) => size.trim()).filter(Boolean)).join(', '),
      sweatshirtSize: sortSizeOptions(String(body?.sweatshirtSize || '').split(',').map((size) => size.trim()).filter(Boolean)).join(', '),
      shoeSize: normalizeShoeSizes(body?.shoeSize),
      beltSize: normalizeBeltSizes(body?.beltSize),
      sizePrices: normalizeSizePrices(body?.sizePrices),
      comfortColors: normalizeComfortColors(body?.comfortColors),
      customProperties: normalizeCustomProperties(body?.customProperties),
      photos: Array.isArray(body?.photos) ? body.photos.filter(Boolean) : [],
      price: body?.price !== undefined ? Number(body.price) : undefined,
      hasBlingOptions: Boolean(body?.hasBlingOptions),
      blingPrice: body?.blingPrice !== undefined && body.blingPrice !== ''
        ? Number(body.blingPrice)
        : null,
      noBlingPrice: body?.noBlingPrice !== undefined && body.noBlingPrice !== ''
        ? Number(body.noBlingPrice)
        : null,
      noBlingDescription: String(body?.noBlingDescription || '').trim(),
      generalDescription: String(body?.generalDescription || '').trim(),
      shippingCost: body?.shippingCost !== undefined ? Number(body.shippingCost) : undefined,
      freeShipping: Boolean(body?.freeShipping),
      outOfStock: Boolean(body?.outOfStock),
      quantity: body?.quantity !== undefined ? Number(body.quantity) : undefined,
      meta: body?.meta,
      videos: body?.videos,
      videoPosters: body?.videoPosters,
      maker: String(body?.maker || '').trim(),
      bagTypes: body?.bagTypes,
      filters: body?.filters,
      shoeTypes: body?.shoeTypes,
      imageWrapper: String(body?.imageWrapper || '').trim(),
      optionPlaceholders: body?.optionPlaceholders,
    },
  };
};

const productPopulatePaths = [
  { path: 'collectionId', select: 'name slug isSystem' },
  { path: 'subCollectionId', select: 'name slug sortOrder collectionId' },
];

const formatProductForDashboard = (product) => ({
  ...product,
  generalDescription: product.generalDescription || (
    product.hasBlingOptions || product.blingPrice != null || product.noBlingPrice != null
      ? product.description
      : ''
  ),
  color: normalizeColors(product.color),
  size: sortSizeOptions(String(product.size || '').split(',').map((size) => size.trim()).filter(Boolean)).join(', '),
  sweatshirtSize: sortSizeOptions(String(product.sweatshirtSize || '').split(',').map((size) => size.trim()).filter(Boolean)).join(', '),
  shoeSize: normalizeShoeSizes(product.shoeSize),
  beltSize: normalizeBeltSizes(product.beltSize),
  sizePrices: normalizeSizePrices(product.sizePrices),
  comfortColors: normalizeComfortColors(product.comfortColors),
  customProperties: normalizeCustomProperties(product.customProperties),
});

export const listProductsGrouped = async (_req, res) => {
  const startedAt = Date.now();
  const collections = await Collection.find().sort({ isSystem: 1, name: 1 }).lean();
  const subcollections = await Subcollection.find().sort({ sortOrder: 1, name: 1 }).lean();
  const products = await Product.find()
    .populate('collectionId', 'name slug isSystem sortOrder')
    .populate('subCollectionId', 'name slug sortOrder')
    .sort({ name: 1 })
    .collation({ locale: 'en', strength: 2 })
    .lean();

  const subcollectionsByCollectionId = subcollections.reduce((groups, subcollection) => {
    const key = String(subcollection.collectionId);
    if (!groups[key]) groups[key] = [];
    groups[key].push(subcollection);
    return groups;
  }, {});

  const productsByCollectionId = products.reduce((groups, product) => {
    const keys = new Set(productMemberships(product).map((entry) => referenceId(entry.collectionId)));
    for (const key of keys) {
      if (!groups[key]) groups[key] = [];
      groups[key].push(product);
    }
    return groups;
  }, {});

  const grouped = collections.map((collection) => ({
    ...collection,
    subcollections: subcollectionsByCollectionId[String(collection._id)] || [],
    products: (productsByCollectionId[String(collection._id)] || [])
      .map((product) => ({
        ...formatProductForDashboard(product),
        collectionName: collection.name,
        displayedSubcollections: productMemberships(product)
          .filter((entry) => referenceId(entry.collectionId) === String(collection._id))
          .map((entry) => (subcollectionsByCollectionId[String(collection._id)] || [])
            .find((sub) => String(sub._id) === referenceId(entry.subCollectionId)))
          .filter(Boolean),
      })),
  }));
  console.log(`[productController] listProductsGrouped in ${Date.now() - startedAt}ms`);
  res.json(grouped);
};

export const listProducts = async (req, res) => {
  const filter = {};
  if (req.query.collectionId) {
    if (!validId(req.query.collectionId)) return res.status(400).json({ error: 'Invalid collection ID.' });
    Object.assign(filter, membershipQuery(objectId(req.query.collectionId)));
  }
  if (req.query.subCollectionId) {
    if (!validId(req.query.subCollectionId)) return res.status(400).json({ error: 'Invalid filter/sub-collection ID.' });
    const subId = objectId(req.query.subCollectionId);
    if (req.query.collectionId) Object.assign(filter, membershipQuery(objectId(req.query.collectionId), [subId]));
    else Object.assign(filter, { $or: [{ subCollectionId: subId }, { 'additionalCollections.subCollectionId': subId }] });
  }

  const products = await Product.find(filter)
    .populate('collectionId', 'name slug isSystem')
    .populate('subCollectionId', 'name slug sortOrder')
    .sort({ name: 1 })
    .collation({ locale: 'en', strength: 2 })
    .lean();

  res.json(products.map(formatProductForDashboard));
};

export const getProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid product ID.' });
  const product = await Product.findById(objectId(req.params.id))
    .populate('collectionId', 'name slug isSystem')
    .populate('subCollectionId', 'name slug sortOrder collectionId')
    .lean();

  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  res.json(formatProductForDashboard(product));
};

export const createProduct = async (req, res) => {
  const body = parseRequestBody(req.body);
  const uploadedPhotos = (req.files?.photos || []).map((file) => `/uploads/${file.filename}`);
  const uploadedVideos = (req.files?.videos || []).map((file) => `/uploads/${file.filename}`);

  if (!uploadedPhotos.length) {
    return res.status(400).json({ error: 'At least one photo is required.' });
  }

  const { errors, data } = validateProductPayload({
    ...body,
    photos: uploadedPhotos,
  });

  if (errors.length) {
    return res.status(400).json({ error: errors.join(' ') });
  }
  if (!validId(String(data.collectionId))) return res.status(400).json({ error: 'Invalid collection ID.' });

  const collection = await Collection.findById(objectId(data.collectionId));
  if (!collection) {
    return res.status(400).json({ error: 'Collection not found.' });
  }

  const subcollectionResult = await resolveSubCollectionId(
    collection._id,
    body.subCollectionId,
    { requireWhenAvailable: false },
  );
  if (subcollectionResult.error) {
    return res.status(400).json({ error: subcollectionResult.error });
  }

  const additionalResult = await resolveAdditionalCollections(
    req.body?.additionalCollections ?? [], collection._id, subcollectionResult.id,
  );
  if (additionalResult.error) return res.status(400).json({ error: additionalResult.error });

  const maxSort = await Product.findOne({ collectionId: collection._id }).sort({ sortOrder: -1 }).select('sortOrder');
  const product = await auditedCatalogCreate('products', Product, {
    name: data.name,
    description: data.description,
    collectionId: collection._id,
    subCollectionId: subcollectionResult.id,
    additionalCollections: additionalResult.assignments,
    hidden: parseBooleanField(body.hidden),
    color: data.color,
    size: data.size,
    sweatshirtSize: data.sweatshirtSize,
    shoeSize: data.shoeSize,
    beltSize: data.beltSize,
    sizePrices: data.sizePrices,
    comfortColors: data.comfortColors,
    customProperties: data.customProperties,
    photos: data.photos,
    price: data.price,
    hasBlingOptions: data.hasBlingOptions,
    blingPrice: data.blingPrice,
    noBlingPrice: data.noBlingPrice,
    noBlingDescription: data.noBlingDescription,
    generalDescription: data.generalDescription || (data.hasBlingOptions ? data.description : ''),
    shippingCost: data.shippingCost ?? 0,
    freeShipping: data.freeShipping,
    outOfStock: (data.quantity ?? 1) === 0,
    quantity: data.quantity ?? 1,
    sortOrder: (maxSort?.sortOrder ?? -1) + 1,
    videos: [...(data.videos || []), ...uploadedVideos],
    videoPosters: data.videoPosters || [],
    meta: data.meta || [],
    maker: data.maker,
    bagTypes: data.bagTypes || [],
    filters: data.filters || [],
    shoeTypes: data.shoeTypes || [],
    imageWrapper: data.imageWrapper,
    optionPlaceholders: data.optionPlaceholders,
  }, 'Product created');

  // Fire-and-forget: any videos too large to safely transcode inline were
  // saved raw (see middleware/upload.js). Kick off background transcoding
  // now but do NOT await it — the whole point is not to block this response
  // on a slow ffmpeg encode. The product already has a playable video path;
  // the background job swaps it for the optimized .webm when it finishes.
  queueVideoTranscode({ productId: product._id, files: req.files?.videos || [] });
  invalidateStorefrontCatalog('product created');

  const populated = await product.populate(productPopulatePaths);
  res.status(201).json(populated);
};

export const updateProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid product ID.' });
  const product = await Product.findById(objectId(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const before = catalogSnapshot(product);
  const body = parseRequestBody(req.body);
  const previousPhotos = [...(product.photos || [])];
  const previousVideos = [...(product.videos || [])];
  const uploadedPhotos = (req.files?.photos || []).map((file) => `/uploads/${file.filename}`);
  const uploadedVideos = (req.files?.videos || []).map((file) => `/uploads/${file.filename}`);
  const { errors, data } = validateProductPayload(body, { requireAll: false });
  if (errors.length) {
    return res.status(400).json({ error: errors.join(' ') });
  }
  const resultingSizeTypes = [
    req.body?.size !== undefined ? data.size : product.size,
    req.body?.sweatshirtSize !== undefined ? data.sweatshirtSize : product.sweatshirtSize,
    req.body?.shoeSize !== undefined ? data.shoeSize : product.shoeSize,
    req.body?.beltSize !== undefined ? data.beltSize : product.beltSize,
  ].filter((value) => String(value || '').split(',').some((size) => size.trim()));
  if (resultingSizeTypes.length > 1) {
    return res.status(400).json({ error: 'Choose only one size type before saving this item.' });
  }

  if (body.hidden !== undefined) product.hidden = parseBooleanField(body.hidden);
  if (data.name) product.name = data.name;
  if (data.description) product.description = data.description;
  if (req.body?.color !== undefined) product.color = data.color;
  if (req.body?.size !== undefined) product.size = data.size;
  if (req.body?.sweatshirtSize !== undefined) product.sweatshirtSize = data.sweatshirtSize;
  if (req.body?.shoeSize !== undefined) product.shoeSize = data.shoeSize;
  if (req.body?.beltSize !== undefined) product.beltSize = data.beltSize;
  if (req.body?.sizePrices !== undefined) product.sizePrices = data.sizePrices;
  if (req.body?.comfortColors !== undefined) product.comfortColors = data.comfortColors;
  if (body.customProperties !== undefined && req.body?.customProperties !== undefined) {
    product.customProperties = data.customProperties;
  }
  if (req.body?.photos !== undefined || uploadedPhotos.length) {
    product.photos = [...(data.photos || []), ...uploadedPhotos];
    if (!product.photos.length) {
      return res.status(400).json({ error: 'At least one photo is required.' });
    }
    if (product.photos.length > 20) {
      await Promise.all(uploadedPhotos.map((photo) => (
        removeUploadedMedia(photo, 'New photo removed because product exceeds the 20-photo limit').catch(() => {})
      )));
      return res.status(400).json({ error: 'A maximum of 20 photos is allowed.' });
    }
  }
  if (req.body?.videos !== undefined || uploadedVideos.length) product.videos = [...(data.videos || []), ...uploadedVideos];
  if (req.body?.videoPosters !== undefined) product.videoPosters = data.videoPosters;
  if (req.body?.meta !== undefined) product.meta = data.meta;
  if (req.body?.maker !== undefined) product.maker = data.maker;
  if (req.body?.bagTypes !== undefined) product.bagTypes = data.bagTypes;
  if (req.body?.filters !== undefined) product.filters = data.filters;
  if (req.body?.shoeTypes !== undefined) product.shoeTypes = data.shoeTypes;
  if (req.body?.imageWrapper !== undefined) product.imageWrapper = data.imageWrapper;
  if (req.body?.optionPlaceholders !== undefined) product.optionPlaceholders = data.optionPlaceholders;
  if (req.body?.price !== undefined) product.price = data.price;
  if (req.body?.hasBlingOptions !== undefined) product.hasBlingOptions = data.hasBlingOptions;
  if (req.body?.blingPrice !== undefined) product.blingPrice = data.blingPrice;
  if (req.body?.noBlingPrice !== undefined) product.noBlingPrice = data.noBlingPrice;
  if (req.body?.noBlingDescription !== undefined) product.noBlingDescription = data.noBlingDescription;
  if (req.body?.generalDescription !== undefined) product.generalDescription = data.generalDescription;
  if (req.body?.shippingCost !== undefined) product.shippingCost = data.shippingCost;
  if (req.body?.freeShipping !== undefined) product.freeShipping = data.freeShipping;
  if (req.body?.quantity !== undefined) product.quantity = data.quantity;
  product.outOfStock = product.quantity === 0;

  if (data.collectionId) {
    if (!validId(String(data.collectionId))) return res.status(400).json({ error: 'Invalid collection ID.' });
    const collection = await Collection.findById(objectId(data.collectionId));
    if (!collection) {
      return res.status(400).json({ error: 'Collection not found.' });
    }
    product.collectionId = collection._id;
  }

  if (body.subCollectionId !== undefined && req.body?.subCollectionId !== undefined) {
    const subcollectionResult = await resolveSubCollectionId(
      product.collectionId,
      body.subCollectionId,
      { requireWhenAvailable: false },
    );
    if (subcollectionResult.error) {
      return res.status(400).json({ error: subcollectionResult.error });
    }
    product.subCollectionId = subcollectionResult.id;
  } else if (data.collectionId && req.body?.collectionId !== undefined) {
    const subcollectionResult = await resolveSubCollectionId(
      product.collectionId,
      null,
      { requireWhenAvailable: false },
    );
    if (subcollectionResult.error) {
      return res.status(400).json({ error: subcollectionResult.error });
    }
    product.subCollectionId = null;
  }

  if (req.body?.additionalCollections !== undefined) {
    const additionalResult = await resolveAdditionalCollections(
      req.body.additionalCollections, product.collectionId, product.subCollectionId,
    );
    if (additionalResult.error) return res.status(400).json({ error: additionalResult.error });
    product.additionalCollections = additionalResult.assignments;
  } else {
    product.additionalCollections = (product.additionalCollections || []).filter((entry) => !(
      referenceId(entry.collectionId) === referenceId(product.collectionId)
      && referenceId(entry.subCollectionId) === referenceId(product.subCollectionId)
    ));
  }

  await auditedCatalogUpdate('products', product, before, 'Product updated');
  invalidateStorefrontCatalog('product updated');

  // Fire-and-forget, same as createProduct: large videos were saved raw so
  // this response isn't held up by ffmpeg; the background job finishes the
  // transcode and swaps the path in the now-saved document.
  queueVideoTranscode({ productId: product._id, files: req.files?.videos || [] });

  const removedPhotos = previousPhotos.filter(
    (photo) => String(photo).startsWith('/uploads/') && !product.photos.includes(photo),
  );
  if (removedPhotos.length) {
    const stillReferenced = new Set(
      (await Product.find({ photos: { $in: removedPhotos } }).select('photos').lean())
        .flatMap((otherProduct) => otherProduct.photos || []),
    );
    await Promise.all(removedPhotos
      .filter((photo) => !stillReferenced.has(photo))
      .map((photo) => removeUploadedMedia(photo, 'Photo removed from product during edit').catch((error) => {
        if (error?.code !== 'ENOENT') console.error(`Failed to remove product photo ${photo}:`, error);
      })));
  }

  const removedVideos = previousVideos.filter(
    (video) => String(video).startsWith('/uploads/') && !product.videos.includes(video),
  );
  if (removedVideos.length) {
    const stillReferenced = new Set(
      (await Product.find({ videos: { $in: removedVideos } }).select('videos').lean())
        .flatMap((otherProduct) => otherProduct.videos || []),
    );
    await Promise.all(removedVideos
      .filter((video) => !stillReferenced.has(video))
      .map((video) => removeUploadedMedia(video, 'Video removed from product during edit').catch((error) => {
        if (error?.code !== 'ENOENT') console.error(`Failed to remove product video ${video}:`, error);
      })));
  }

  const populated = await product.populate(productPopulatePaths);
  res.json(populated);
};

export const deleteProduct = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid product ID.' });
  const product = await Product.findById(objectId(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  await auditedRemoval({ targets: [catalogRemovalTarget('products', product)], reason: 'Product deleted' },
    () => product.deleteOne());

  const uploadedMedia = [...(product.photos || []), ...(product.videos || [])]
    .filter((media) => String(media).startsWith('/uploads/'));
  if (uploadedMedia.length) {
    const referencedProducts = await Product.find({
      $or: [{ photos: { $in: uploadedMedia } }, { videos: { $in: uploadedMedia } }],
    }).select('photos videos').lean();
    const stillReferenced = new Set(referencedProducts.flatMap((item) => [
      ...(item.photos || []),
      ...(item.videos || []),
    ]));
    await Promise.all(uploadedMedia
      .filter((media) => !stillReferenced.has(media))
      .map((media) => removeUploadedMedia(media, 'Product deleted').catch((error) => {
        if (error?.code !== 'ENOENT') console.error(`Failed to remove product media ${media}:`, error);
      })));
  }

  invalidateStorefrontCatalog('product deleted');
  res.json({ success: true });
};
