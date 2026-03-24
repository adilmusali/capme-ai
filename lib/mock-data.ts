import type { Event, MediaFile, Claim, Payment } from './types';

const defaultUploadPolicy = {
  uploadExpiresAt: null,
  uploadMaxFilesTotal: null,
  uploadLinksEnabled: true,
  uploadPasscodeRequired: false,
} as const;

export const MOCK_EVENTS: Event[] = [
  { id: 'evt_001', name: 'Summer Wedding 2024', date: '2024-06-15', status: 'active', uploads: 234, claims: 45, revenue: 180, qrCode: 'https://capme.ai/upload/evt_001', qrScans: 412, ...defaultUploadPolicy },
  { id: 'evt_002', name: 'Corporate Retreat', date: '2024-06-10', status: 'completed', uploads: 156, claims: 23, revenue: 92, qrCode: 'https://capme.ai/upload/evt_002', qrScans: 189, ...defaultUploadPolicy },
  { id: 'evt_003', name: 'Birthday Party', date: '2024-06-08', status: 'active', uploads: 89, claims: 12, revenue: 48, qrCode: 'https://capme.ai/upload/evt_003', qrScans: 67, ...defaultUploadPolicy },
  { id: 'evt_004', name: 'College Reunion', date: '2024-06-05', status: 'completed', uploads: 445, claims: 78, revenue: 312, qrCode: 'https://capme.ai/upload/evt_004', qrScans: 523, ...defaultUploadPolicy },
];

export const MOCK_MEDIA_FILES: MediaFile[] = [
  { id: 'media_001', filename: 'wedding_001.jpg', eventId: 'evt_001', eventName: 'Summer Wedding 2024', type: 'image', url: 'https://images.pexels.com/photos/2253870/pexels-photo-2253870.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-15', facesDetected: 3, size: '2.4 MB', uploader: 'John Doe' },
  { id: 'media_002', filename: 'wedding_002.mp4', eventId: 'evt_001', eventName: 'Summer Wedding 2024', type: 'video', url: 'https://images.pexels.com/photos/2253879/pexels-photo-2253879.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-15', facesDetected: 5, size: '15.2 MB' },
  { id: 'media_003', filename: 'corporate_001.jpg', eventId: 'evt_002', eventName: 'Corporate Retreat', type: 'image', url: 'https://images.pexels.com/photos/2608517/pexels-photo-2608517.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-10', facesDetected: 8, size: '3.1 MB' },
  { id: 'media_004', filename: 'birthday_001.jpg', eventId: 'evt_003', eventName: 'Birthday Party', type: 'image', url: 'https://images.pexels.com/photos/2747449/pexels-photo-2747449.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-08', facesDetected: 2, size: '1.8 MB', uploader: 'Sarah Smith' },
  { id: 'media_005', filename: 'reunion_001.jpg', eventId: 'evt_004', eventName: 'College Reunion', type: 'image', url: 'https://images.pexels.com/photos/3184465/pexels-photo-3184465.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-05', facesDetected: 12, size: '4.2 MB' },
  { id: 'media_006', filename: 'reunion_002.mp4', eventId: 'evt_004', eventName: 'College Reunion', type: 'video', url: 'https://images.pexels.com/photos/3184338/pexels-photo-3184338.jpeg?auto=compress&cs=tinysrgb&w=400', uploadDate: '2024-06-05', facesDetected: 7, size: '22.5 MB' },
];

export const MOCK_CLAIMS: Claim[] = [
  { id: 'claim_001', eventId: 'evt_001', eventName: 'Summer Wedding 2024', userEmail: 'john.doe@email.com', matchCount: 8, amount: 3.99, status: 'pending', createdAt: '2024-06-15T10:30:00Z', selfieUrl: 'https://images.pexels.com/photos/2379004/pexels-photo-2379004.jpeg?auto=compress&cs=tinysrgb&w=400' },
  { id: 'claim_002', eventId: 'evt_002', eventName: 'Corporate Retreat', userEmail: 'sarah.smith@company.com', matchCount: 12, amount: 3.99, status: 'approved', createdAt: '2024-06-14T15:45:00Z', selfieUrl: 'https://images.pexels.com/photos/1239291/pexels-photo-1239291.jpeg?auto=compress&cs=tinysrgb&w=400' },
  { id: 'claim_003', eventId: 'evt_003', eventName: 'Birthday Party', userEmail: 'mike.johnson@email.com', matchCount: 5, amount: 3.99, status: 'paid', createdAt: '2024-06-13T09:20:00Z', selfieUrl: 'https://images.pexels.com/photos/1222271/pexels-photo-1222271.jpeg?auto=compress&cs=tinysrgb&w=400' },
  { id: 'claim_004', eventId: 'evt_004', eventName: 'College Reunion', userEmail: 'lisa.brown@alumni.edu', matchCount: 15, amount: 3.99, status: 'rejected', createdAt: '2024-06-12T14:10:00Z', selfieUrl: 'https://images.pexels.com/photos/1130626/pexels-photo-1130626.jpeg?auto=compress&cs=tinysrgb&w=400' },
];

export const MOCK_PAYMENTS: Payment[] = [
  { id: 'pay_001', claimId: 'claim_003', eventId: 'evt_003', eventName: 'Birthday Party', userEmail: 'mike.johnson@email.com', amount: 3.99, currency: 'usd', paymentType: 'one_time', status: 'succeeded', createdAt: '2024-06-13T09:25:00Z' },
  { id: 'pay_002', claimId: 'claim_001', eventId: 'evt_001', eventName: 'Summer Wedding 2024', userEmail: 'john.doe@email.com', amount: 3.99, currency: 'usd', paymentType: 'one_time', status: 'succeeded', createdAt: '2024-06-16T11:00:00Z' },
  { id: 'pay_003', eventId: 'evt_001', eventName: 'Summer Wedding 2024', userEmail: 'jane@email.com', amount: 3.99, currency: 'usd', paymentType: 'one_time', status: 'succeeded', createdAt: '2024-06-16T14:30:00Z' },
  { id: 'pay_004', eventId: 'evt_004', eventName: 'College Reunion', userEmail: 'lisa.brown@alumni.edu', amount: 3.99, currency: 'usd', paymentType: 'one_time', status: 'succeeded', createdAt: '2024-06-12T16:00:00Z' },
  { id: 'pay_005', eventId: 'evt_002', eventName: 'Corporate Retreat', userEmail: 'sarah.smith@company.com', amount: 3.99, currency: 'usd', paymentType: 'one_time', status: 'pending', createdAt: '2024-06-14T18:00:00Z' },
];

/** Event list for dropdowns/filters (id + name only) */
export const ORGANIZER_EVENTS = MOCK_EVENTS.map((e) => ({ id: e.id, name: e.name }));

/** Face record for Face Library: one per detected face, derived from media */
export interface FaceRecord {
  id: string;
  faceId: string;
  mediaId: string;
  mediaUrl: string;
  mediaFilename: string;
  eventId: string;
  eventName: string;
  createdAt: string;
}

function buildMockFaces(): FaceRecord[] {
  const faces: FaceRecord[] = [];
  let idx = 0;
  for (const media of MOCK_MEDIA_FILES) {
    for (let i = 0; i < media.facesDetected; i++) {
      idx++;
      faces.push({
        id: `face_${media.id}_${i}`,
        faceId: `fid_${idx}`,
        mediaId: media.id,
        mediaUrl: media.url,
        mediaFilename: media.filename,
        eventId: media.eventId,
        eventName: media.eventName,
        createdAt: `${media.uploadDate}T12:00:00Z`,
      });
    }
  }
  return faces;
}

export const MOCK_FACES = buildMockFaces();
