import { CameraFeedType } from './types';

export const API_BASE_URL = 'http://localhost:5000';

// Feeds are now correctly mapped. The ambulance is at Junction B.
export const CAMERA_FEEDS: CameraFeedType[] = [
    { id: 'junction_a', name: 'Junction A (Main St)', streamUrl: 'https://videos.pexels.com/video-files/853875/853875-hd.mp4' },
    { id: 'junction_b', name: 'Junction B (Highway)', streamUrl: 'https://videos.pexels.com/video-files/5799794/5799794-hd.mp4' },
    { id: 'junction_c', name: 'Junction C (Side Rd)', streamUrl: 'https://videos.pexels.com/video-files/5495831/5495831-hd.mp4' },
];

export const JUNCTION_MAPPING: Record<string, string> = {
    'A': 'junction_a',
    'B': 'junction_b',
    'C': 'junction_c',
};