import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { mediaSlug } from '../utils/mediaNames.js';
import multer from 'multer';
import sharp from 'sharp';
import { SuccessStory } from '../models/SuccessStory.js';

import { listStories } from './successStories.js';

const router = Router();

const upload = multer({ limits: { fileSize: 12 * 1024 * 1024, fields: 5, fieldSize: 5000, files: 1 } });
function readPhoto(req, res, next) {
  upload.single('photo')(req, res, (error) => {
    if (error || !req.file) return res.status(400).json({ error: 'Choose one photo up to 12 MB.' });
    next();
  });
}

const valid = (text, limit) => typeof text === 'string' && text.length <= limit;

async function convertPhoto(req, res, next) {
  if (!valid(req.body.alt ?? '', 300)) return res.status(400).json({ error: 'Keep the photo description within 300 characters.' });
  let photo;
  try {
    const image = sharp(req.file.buffer, { limitInputPixels: 60000000 });
    const { format } = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('Unsupported format');
    photo = await image.rotate().resize(1800, 1800, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
  } catch {
    return res.status(400).json({ error: 'Choose a readable JPEG, PNG or WebP photo up to 60 megapixels.' });
  }
  const { data, info: { width, height } } = photo;
  req.picture = { data, width, height, alt: (req.body.alt ?? '').trim() };
  next();
}

// Include supplied story text in the same database write as a photo change.
function storyDetails(req, res, next) {
  req.storyDetails = {};
  for (const [field, limit] of [['title', 120], ['description', 1000]]) {
    if (req.body[field] === undefined) continue;
    if (!valid(req.body[field], limit)) {
      return res.status(400).json({ error: 'Keep the title within 120 characters and the story within 1000 characters.' });
    }
    req.storyDetails[field] = req.body[field].trim();
  }
  next();
}

function optionalRevision(req, res, next) {
  if (req.body.revision !== undefined) return currentStory(req, res, next);
  next();
}

router.get('/', (_req, res) => listStories(res, true));

router.post('/', readPhoto, convertPhoto, storyDetails, optionalRevision, async (req, res) => {
  const { id = '', title = '', description = '' } = req.body;
  const { data, width, height, alt } = req.picture;
  if (typeof id !== 'string' || (!id && (!valid(title, 120) || !valid(description, 1000)))) {
    return res.status(400).json({ error: 'Keep the title within 120 characters and the story within 1000 characters.' });
  }
  if (id) {
    // Reserve space for metadata and keep concurrent additions below MongoDB's document limit.
    const result = await SuccessStory.updateOne({
      ...req.storyFilter, _id: id, published: true, withoutPhoto: { $ne: true },
      $expr: { $lt: [{ $bsonSize: '$$ROOT' }, 15 * 1024 * 1024 - data.length] },
    }, { $push: { pictures: { data, width, height, alt } }, $set: req.storyDetails }, { runValidators: true });
    if (!result.matchedCount) return res.status(409).json({ error: 'This story changed, is full, or is unavailable. Reload stories before publishing again.' });
    return res.status(201).json({ id });
  }
  let slug;
  try {
    slug = mediaSlug(title);
  } catch {
    slug = `success-story-${randomUUID()}`;
  }
  try {
    const story = await SuccessStory.create({
      _id: slug, title, description, photoAlt: alt, photoWidth: width, photoHeight: height, photoData: data,
    });
    res.status(201).json({ id: story._id });
  } catch (error) {
    if (error.code !== 11000) throw error;
    res.status(409).json({ error: 'Choose the existing story or give the new story a different title.' });
  }
});

// Photo positions can change when another editor removes a picture. Match the
// revision both when reading and when writing so a stale choice cannot win.
function currentStory(req, res, next) {
  const revision = req.body?.revision;
  if (!/^[0-9]{1,15}$/.test(String(revision)) || !['number', 'string'].includes(typeof revision)) {
    return res.status(400).json({ error: 'Reload the story before editing.' });
  }
  req.storyFilter = {
    _id: req.params.id, published: true,
    updatedAt: Number(revision) ? new Date(Number(revision)) : null,
  };
  next();
}

function conflict(res) {
  return res.status(409).json({ error: 'The story changed or is unavailable. Reload stories before editing again.' });
}

async function save(req, res, update) {
  const result = await SuccessStory.updateOne(req.storyFilter, update, { runValidators: true });
  if (!result.matchedCount) return conflict(res);
  return res.json({ id: req.params.id });
}

router.patch('/:id', currentStory, async (req, res) => {
  const { title = '', description = '' } = req.body;
  if (!valid(title, 120) || !valid(description, 1000)) {
    return res.status(400).json({ error: 'Keep the title within 120 characters and the story within 1000 characters.' });
  }
  return save(req, res, { $set: { title: title.trim(), description: description.trim() } });
});

function cover({ data, width, height, alt }) {
  return { photoData: data, photoWidth: width, photoHeight: height, photoAlt: alt, withoutPhoto: false };
}

async function editPhoto(req, res) {
  const index = Number(req.params.index);
  if (!Number.isSafeInteger(index) || index < 0) return res.sendStatus(400);
  const story = await SuccessStory.findOne(req.storyFilter).select('+photoData +pictures.data');
  if (!story) return conflict(res);
  const picture = req.picture;
  if (index > story.pictures.length || (story.withoutPhoto && !picture)) return res.sendStatus(404);
  if (picture) {
    const old = index ? story.pictures[index - 1].data : story.photoData;
    const bytes = story.pictures.reduce((total, item) => total + item.data.length, story.photoData?.length || 0);
    if (bytes - (old?.length || 0) + picture.data.length > 15 * 1024 * 1024) {
      return res.status(413).json({ error: 'This photo would make the story too large. Choose a smaller image.' });
    }
    return save(req, res, { $set: { ...req.storyDetails, ...(index ? { [`pictures.${index - 1}`]: picture } : cover(picture)) } });
  }
  if (index) return save(req, res, { $pull: { pictures: { _id: story.pictures[index - 1]._id } } });
  if (story.pictures.length) {
    return save(req, res, { $set: cover(story.pictures[0]), $pop: { pictures: -1 } });
  }
  return save(req, res, {
    $set: { withoutPhoto: true },
    $unset: { photoData: 1, photoWidth: 1, photoHeight: 1, photoAlt: 1 },
  });
}

router.put('/:id/photos/:index', readPhoto, currentStory, convertPhoto, storyDetails, editPhoto);
router.delete('/:id/photos/:index', currentStory, editPhoto);

export default router;
