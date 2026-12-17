import { Router } from 'express';
import { SuccessStory } from '../models/SuccessStory.js';

const router = Router();
const photoSuffix = '-picture-01.webp';

export async function listStories(res, editing = false) {
  const stories = await SuccessStory.find({ published: true })
    .select('updatedAt withoutPhoto title description photoAlt photoWidth photoHeight pictures.width pictures.height pictures.alt')
    .sort({ createdAt: -1, _id: 1 })
    .lean();
  res.set('Cache-Control', 'no-store');
  res.json(stories.filter(story => editing || !story.withoutPhoto).map(story => {
    const revision = story.updatedAt?.getTime() || 0;
    const base = `/api/success-stories/photos/${story._id}`;
    const version = revision ? `?v=${revision}` : '';
    return {
      id: story._id,
      title: story.title,
      description: story.description,
      ...(editing ? { revision } : {}),
      photo: story.withoutPhoto ? null : base + photoSuffix + version,
      pictures: (story.pictures || []).map(({ alt, width, height }, index) => ({
        photo: `${base}-picture-${String(index + 2).padStart(2, '0')}.webp${version}`, alt, width, height,
      })),
      alt: story.photoAlt,
      width: story.photoWidth,
      height: story.photoHeight,
    };
  }));
}

router.get('/', (_req, res) => listStories(res));

router.get('/photos/:filename', async (req, res) => {
  const match = /^([a-z0-9-]+)-picture-([0-9]{2,6})\.webp$/.exec(req.params.filename);
  if (!match || Number(match[2]) < 1) return res.sendStatus(404);
  const index = Number(match[2]) - 2;
  const query = SuccessStory.findOne({ _id: match[1], published: true });
  const story = index < 0
    ? await query.select('+photoData -pictures')
    : await query.select('+pictures.data').slice('pictures', [index, 1]);
  const data = index < 0 ? story?.photoData : story?.pictures?.[0]?.data;
  if (!data?.length) return res.sendStatus(404);
  return res.set('Cache-Control', 'no-cache').type('image/webp').send(Buffer.from(data));
});

export default router;
