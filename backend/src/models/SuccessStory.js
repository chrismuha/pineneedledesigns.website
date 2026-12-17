import mongoose from 'mongoose';

function needsCover() {
  return !this.get('withoutPhoto');
}

const successStorySchema = new mongoose.Schema({
  _id: { type: String, required: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  withoutPhoto: { type: Boolean, default: false },
  photoAlt: { type: String, required: needsCover, trim: true },
  photoWidth: { type: Number, required: needsCover, min: 1, validate: Number.isInteger },
  photoHeight: { type: Number, required: needsCover, min: 1, validate: Number.isInteger },
  photoData: { type: Buffer, required: needsCover, select: false },
  pictures: [{
    alt: { type: String, required: true, trim: true },
    width: Number,
    height: Number,
    data: { type: Buffer, required: true, select: false },
  }],
  published: { type: Boolean, default: true },
}, { collection: 'successstories', timestamps: true });

export const SuccessStory = mongoose.model('SuccessStory', successStorySchema);
