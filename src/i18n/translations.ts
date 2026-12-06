import type { Language } from '../types/lifeline';

export function formatBst(utcIso: string | number | Date): string {
  try {
    const date = new Date(utcIso);
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }).format(date) + ' BST'
    );
  } catch {
    return '—';
  }
}

export const ROLE_LABELS: Record<string, { en: string; bn: string }> = {
  SUPER_ADMIN: { en: 'Super Admin', bn: 'সুপার অ্যাডমিন' },
  ADMIN: { en: 'Admin', bn: 'অ্যাডমিন' },
  OPERATOR: { en: 'Emergency Operator', bn: 'জরুরি অপারেটর' },
  HOSPITAL_ADMIN: { en: 'Hospital Admin', bn: 'হাসপাতাল প্রশাসক' },
  DOCTOR: { en: 'Doctor', bn: 'চিকিৎসক' },
  PHARMACY_ADMIN: { en: 'Pharmacy Admin', bn: 'ফার্মেসি প্রশাসক' },
  AMBULANCE_DRIVER: { en: 'Ambulance Driver', bn: 'অ্যাম্বুলেন্স চালক' },
  EMERGENCY_DRIVER: { en: 'Emergency Driver', bn: 'জরুরি যান চালক' },
  BLOOD_DONOR: { en: 'Blood Donor', bn: 'রক্তদাতা' },
  VOLUNTEER: { en: 'Volunteer', bn: 'স্বেচ্ছাসেবক' },
  FAMILY_MEMBER: { en: 'Family Contact', bn: 'পরিবারের সদস্য' },
  GENERAL_USER: { en: 'Patient / Citizen', bn: 'রোগী / নাগরিক' },
};

export const EMERGENCY_CATEGORIES = [
  { code: 'MEDICAL', en: 'Medical Emergency', bn: 'চিকিৎসা জরুরি' },
  { code: 'ROAD_ACCIDENT', en: 'Road Accident', bn: 'সড়ক দুর্ঘটনা' },
  { code: 'BLOOD', en: 'Blood Emergency', bn: 'জরুরি রক্ত' },
  { code: 'AMBULANCE', en: 'Ambulance Request', bn: 'অ্যাম্বুলেন্স অনুরোধ' },
  { code: 'HEART', en: 'Heart / Cardiac', bn: 'হৃদরোগ জরুরি' },
  { code: 'FIRE', en: 'Fire Emergency', bn: 'অগ্নিকাণ্ড' },
  { code: 'DISASTER', en: 'Disaster / Flood', bn: 'দুর্যোগ ও বন্যা' },
  { code: 'RESCUE', en: 'Rescue Assistance', bn: 'উদ্ধার সহায়তা' },
  { code: 'HOSPITAL', en: 'Hospital Assistance', bn: 'হাসপাতাল সহায়তা' },
  { code: 'OTHER', en: 'Other Emergency', bn: 'অন্যান্য জরুরি' },
];

export const TEXT: Record<Language, Record<string, string>> = {
  en: {
    brand: 'LifeLine BD',
    tagline: 'Connecting People, Saving Lives.',
    heroHeadline: 'Emergency response, live ambulance tracking, and verified healthcare across Bangladesh.',
    heroSub:
      'Trigger a 1-tap SOS with live GPS sharing, locate verified ICUs and compatible blood donors, or consult our bilingual first-aid assistant.',
    triggerSos: 'Trigger 1-Tap SOS',
    call999: 'Call 999',
    signIn: 'Sign In / Create Account',
    signOut: 'Sign Out',
    navPortal: 'Role Portal',
    navCommand: 'Command Map',
    navSos: 'SOS Center',
    navHospitals: 'Hospitals & Doctors',
    navBlood: 'Blood Network',
    navAmbulances: 'Ambulances',
    navAi: 'AI Assistant',
    navFamily: 'Family & Medical',
    navPharmacy: 'Pharmacy',
    navDisasters: 'Disasters & Rescue',
    navRecords: 'Record Center',
    navAdmin: 'Admin Console',
    enableGps: 'Enable Live GPS',
    gpsConsentNotice:
      'LifeLine BD only reads your GPS coordinates when you explicitly enable location tracking or send an SOS. You can stop sharing anytime.',
    staleWarning: 'Location signal is older than 30s — verify pin before dispatch.',
    offlineWarning: 'Internet connection unavailable. Call 999 or send an SMS with your last coordinates.',
    stopSharing: 'Stop Live Sharing',
    shareLink: 'Create Expiring Tracking Link',
  },
  bn: {
    brand: 'লাইফলাইন বিডি',
    tagline: 'মানুষকে সংযুক্ত করা, জীবন বাঁচানো।',
    heroHeadline: 'বাংলাদেশ জুড়ে জরুরি সাড়া, লাইভ অ্যাম্বুলেন্স ট্র্যাকিং এবং যাচাইকৃত স্বাস্থ্যসেবা।',
    heroSub:
      'লাইভ জিপিএস সহ ১-ট্যাপ এসওএস পাঠান, কাছের আইসিইউ ও রক্তদাতা খুঁজুন, অথবা বাংলা-ইংরেজি এআই জরুরি সহায়কের পরামর্শ নিন।',
    triggerSos: '১-ট্যাপ এসওএস পাঠান',
    call999: '৯৯৯ কল করুন',
    signIn: 'সাইন ইন / অ্যাকাউন্ট তৈরি',
    signOut: 'সাইন আউট',
    navPortal: 'রোল পোর্টাল',
    navCommand: 'কমান্ড ম্যাপ',
    navSos: 'এসওএস কেন্দ্র',
    navHospitals: 'হাসপাতাল ও ডাক্তার',
    navBlood: 'রক্তদাতা নেটওয়ার্ক',
    navAmbulances: 'অ্যাম্বুলেন্স',
    navAi: 'এআই সহায়ক',
    navFamily: 'পরিবার ও মেডিকেল',
    navPharmacy: 'ফার্মেসি ও ওষুধ',
    navDisasters: 'দুর্যোগ ও উদ্ধার',
    navRecords: 'রেকর্ড সেন্টার',
    navAdmin: 'অ্যাডমিন প্যানেল',
    enableGps: 'লাইভ জিপিএস চালু করুন',
    gpsConsentNotice:
      'আপনার স্পষ্ট অনুমতি ছাড়া লাইফলাইন বিডি কখনোই অবস্থান ট্র্যাক করে না। যেকোনো সময় শেয়ারিং বন্ধ করতে পারবেন।',
    staleWarning: 'জিপিএস তথ্য ৩০ সেকেন্ডের বেশি পুরনো — পাঠানোর আগে পিন যাচাই করুন।',
    offlineWarning: 'ইন্টারনেট সংযোগ বিচ্ছিন্ন। জরুরি প্রয়োজনে সরাসরি ৯৯৯-এ কল করুন বা এসএমএস পাঠান।',
    stopSharing: 'লাইভ শেয়ারিং বন্ধ করুন',
    shareLink: 'মেয়াদোত্তীর্ণ ট্র্যাকিং লিংক তৈরি',
  },
};
