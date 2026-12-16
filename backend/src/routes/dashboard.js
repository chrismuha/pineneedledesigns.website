import { Router } from 'express';
import { getDashboardStats } from '../controllers/dashboardController.js';

import { mediaSlug } from '../utils/mediaNames.js';
import multer from 'multer';
import sharp from 'sharp';
import { SuccessStory } from '../models/SuccessStory.js';

const router = Router();

router.get('/stats', getDashboardStats);

const upload = multer({ limits: { fileSize: 12 * 1024 * 1024, fields: 4, fieldSize: 5000, files: 1 } });
router.post('/success-stories', (req, res, next) => {
  upload.single('photo')(req, res, (error) => {
    if (error || !req.file) return res.status(400).json({ error: 'Choose one photo up to 12 MB.' });
    next();
  });
}, async (req, res) => {
  const { id = '', title, description, alt } = req.body;
  const valid = (text, limit) => typeof text === 'string' && text.trim() && text.length <= limit;
  if (typeof id !== 'string' || !valid(alt, 300) || (!id && (!valid(title, 120) || !valid(description, 1000)))) {
    return res.status(400).json({ error: 'Complete the story and photo description.' });
  }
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
  if (id) {
    // Reserve space for metadata and keep concurrent additions below MongoDB's document limit.
    const result = await SuccessStory.updateOne({
      _id: id, published: true,
      $expr: { $lt: [{ $bsonSize: '$$ROOT' }, 15 * 1024 * 1024 - data.length] },
    }, { $push: { pictures: { data, width, height, alt } } }, { runValidators: true });
    if (!result.matchedCount) return res.status(409).json({ error: 'This story is full or unavailable. Choose another story or create one.' });
    return res.status(201).json({ id });
  }
  let slug;
  try {
    slug = mediaSlug(title);
  } catch {
    return res.status(400).json({ error: 'Include letters or numbers in the story title.' });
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

export default router;
