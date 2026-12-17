import { Router } from 'express';
import { getDashboardStats } from '../controllers/dashboardController.js';

import storyEditor from './storyEditor.js';

const router = Router();

router.get('/stats', getDashboardStats);
router.use('/success-stories', storyEditor);

export default router;
