import { Router } from 'express';
import { SuccessStory } from '../models/SuccessStory.js';

const router = Router();
const photoSuffix = '-picture-01.webp';

router.get('/', async (_req, res) => {
  const stories = await SuccessStory.find({ published: true })
    .select('title description photoAlt photoWidth photoHeight')
    .sort({ createdAt: -1, _id: 1 })
    .lean();
  res.json(stories.map((story) => ({
    id: story._id,
    title: story.title,
    description: story.description,
    photo: `/api/success-stories/photos/${story._id}${photoSuffix}`,
    alt: story.photoAlt,
    width: story.photoWidth,
    height: story.photoHeight,
  })));
});

router.get('/photos/:filename', async (req, res) => {
  const { filename } = req.params;
  if (!filename.endsWith(photoSuffix)) return res.sendStatus(404);
  const id = filename.slice(0, -photoSuffix.length);
  const story = await SuccessStory.findOne({ _id: id, published: true }).select('+photoData');
  if (!story?.photoData?.length) return res.sendStatus(404);
  return res.type('image/webp').send(Buffer.from(story.photoData));
});

export default router;
