import { readFile } from 'node:fs/promises';
import { SuccessStory } from '../models/SuccessStory.js';

const firstStoryId = 'halloween-bridal-alteration';
const firstStoryFile = new URL('../data/success-stories/halloween-bridal-alteration-picture-01.webp', import.meta.url);

export const seedSuccessStories = async () => {
  if (await SuccessStory.exists({ _id: firstStoryId })) return;

  const photoData = await readFile(firstStoryFile);
  const now = new Date();
  await SuccessStory.updateOne(
    { _id: firstStoryId },
    {
      $setOnInsert: {
        title: 'A Gothic Halloween Wedding',
        description: 'Wende took this wedding gown down five sizes and gave it an autumnal, gothic look for a Halloween bride.',
        photoAlt: 'Bride in an autumn field wearing a wedding gown with a black lace-up back and fall leaf details',
        photoWidth: 960,
        photoHeight: 1440,
        photoData,
        published: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true, runValidators: true, timestamps: false },
  );
};
