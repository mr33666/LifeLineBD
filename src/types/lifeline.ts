export type Language = 'en' | 'bn';

export type NavSection =
  | 'portal'
  | 'command'
  | 'sos'
  | 'hospitals'
  | 'blood'
  | 'ambulances'
  | 'ai'
  | 'family'
  | 'pharmacy'
  | 'disasters'
  | 'records'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  district: string | null;
  bloodGroup: string | null;
  preferredLang: Language;
  activeRole: string;
  rolesJson: string[];
  credentialRef: string | null;
  organizationName: string | null;
  verificationStatus: string;
  accountStatus: string;
}

export interface UserSession {
  id: number;
  deviceLabel: string;
  platform: string;
  ipHash: string;
  isActive: boolean;
  lastActiveAt: string;
  createdAt: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracyM: number;
  address: string;
  source: 'GPS' | 'MANUAL' | 'DEFAULT';
  updatedAt: number;
  consentGranted: boolean;
}

export interface EmergencyTimelineItem {
  id: number;
  requestId: number;
  fromStatus: string;
  toStatus: string;
  changedByUid: string;
  changedByName: string;
  reason: string;
  changedAt: string;
}

export interface EmergencyRequest {
  id: number;
  code: string;
  userId: number;
  requesterName: string;
  requesterPhone: string;
  category: string;
  priority: string;
  status: string;
  lat: number;
  lng: number;
  address: string;
  description: string;
  assignedResponderName: string | null;
  assignedVehiclePlate: string | null;
  cancelReason: string | null;
  feedbackRating: number | null;
  feedbackComment: string | null;
  createdAt: string;
  updatedAt: string;
  shareToken?: string;
  timeline?: EmergencyTimelineItem[];
}

export interface Hospital {
  id: number;
  name: string;
  nameBn: string;
  facilityType: string;
  upazilaThana: string;
  district: string;
  division: string;
  address: string;
  lat: number;
  lng: number;
  erPhone: string;
  hotlineSecondary: string | null;
  regNo: string;
  verifiedStatus: string;
  traumaLevel: string;
  erAvailable: boolean;
  icuBedsAvailable: number;
  ccuBedsAvailable: number;
  nicuBedsAvailable: number;
  burnUnitBedsAvailable: number;
  generalBedsAvailable: number;
  oxygenAvailable: boolean;
  hasBloodBank: boolean;
  hasCtMri: boolean;
  hasDialysis: boolean;
  hasAmbulanceBay: boolean;
  hasHelipad: boolean;
  emergencyFeeBdt: number;
  visitingHours: string;
  servicesJson: string[];
  departmentsJson: string[];
  bedUpdatedAt: string;
  ratingAvg: number;
  distanceKm: number;
  dataFresh: boolean;
  bedDataAgeMinutes: number;
}

export interface Doctor {
  id: number;
  userId?: number | null;
  hospitalId: number;
  hospitalName: string;
  district: string;
  name: string;
  nameBn: string;
  bmdcReg: string;
  specialization: string;
  qualification: string;
  chamberSchedule: string;
  experienceYears: number;
  languages: string;
  consultationFeeBdt: number;
  onlineAvailable: boolean;
  verifiedStatus: string;
  ratingAvg: number;
  distanceKm: number;
}

export interface Appointment {
  id: number;
  patientId: number;
  patientName: string | null;
  doctorId: number;
  doctorName: string | null;
  hospitalId: number;
  hospitalName: string | null;
  mode: string;
  scheduledAt: string;
  status: string;
  notes: string | null;
  prescriptionSummary: string | null;
  createdAt: string;
}

export interface BloodDonor {
  id: number;
  userId?: number | null;
  fullName: string;
  phone: string;
  bloodGroup: string;
  district: string;
  lat: number;
  lng: number;
  isAvailable: boolean;
  verifiedStatus: string;
  lastDonationDate: string | null;
  totalDonations: number;
  distanceKm: number;
  isExactMatch?: boolean;
}

export interface BloodBank {
  id: number;
  name: string;
  district: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  licenseNo: string;
  verifiedStatus: string;
  inventoryJson: Record<string, { units: number; nearestExpiry: string }>;
  distanceKm: number;
}

export interface BloodRequest {
  id: number;
  code: string;
  patientName: string;
  bloodGroup: string;
  unitsNeeded: number;
  hospitalName: string;
  district: string;
  lat: number;
  lng: number;
  urgency: string;
  status: string;
  matchedDonorName: string | null;
  createdAt: string;
}

export interface Ambulance {
  id: number;
  driverUid: string;
  driverName: string;
  driverPhone: string;
  licenseNo: string;
  vehiclePlate: string;
  vehicleType: string;
  isVerifiedAmbulance: boolean;
  hospitalName: string;
  district: string;
  lat: number;
  lng: number;
  isOnline: boolean;
  baseFareBdt: number;
  perKmFareBdt: number;
  equipmentJson: string[];
  ratingAvg: number;
  distanceKm: number;
  etaMinutes: number;
}

export interface Trip {
  id: number;
  code: string;
  ambulanceId: number;
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
  destLat: number;
  destLng: number;
  destAddress: string;
  distanceKm: number;
  etaMinutes: number;
  fareBdt: number;
  paymentStatus: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
}

export interface Pharmacy {
  id: number;
  name: string;
  district: string;
  address: string;
  lat: number;
  lng: number;
  phone: string;
  licenseNo: string;
  verifiedStatus: string;
  isOpen24h: boolean;
  medicinesJson: Array<{
    name: string;
    generic: string;
    priceBdt: number;
    inStock: boolean;
    rxRequired: boolean;
  }>;
  distanceKm: number;
}

export interface DisasterEvent {
  id: number;
  title: string;
  titleBn: string;
  eventType: string;
  severity: string;
  district: string;
  lat: number;
  lng: number;
  radiusKm: number;
  description: string;
  isVerified: boolean;
  status: string;
  createdAt: string;
}

export interface EmergencyShelter {
  id: number;
  name: string;
  district: string;
  address: string;
  lat: number;
  lng: number;
  capacity: number;
  occupancy: number;
  facilities: string;
  isVerified: boolean;
  distanceKm: number;
}

export interface VolunteerTask {
  id: number;
  disasterId: number | null;
  title: string;
  district: string;
  assignedVolunteerName: string | null;
  status: string;
}

export interface EmergencyContact {
  id: number;
  name: string;
  relationship: string;
  phone: string;
  isVerified: boolean;
  notifyOnSos: boolean;
  shareLocation: boolean;
  shareMedical: boolean;
}

export interface MedicalProfile {
  bloodGroup: string;
  allergies: string;
  conditions: string;
  medications: string;
  vaccinations: string;
  emergencyNotes: string;
  consentShareWithResponders: boolean;
}

export interface MedicalRecord {
  id: number;
  recordType: string;
  title: string;
  providerName: string;
  summary: string;
  recordedDate: string;
  visibility: string;
  deletedAt: string | null;
  createdAt: string;
}

export interface MedicationReminder {
  id: number;
  medicineName: string;
  dosage: string;
  scheduleTime: string;
  refillDate: string;
  isActive: boolean;
}

export interface UnifiedRecord {
  id: string;
  section: string;
  title: string;
  subtitle: string;
  status: string;
  utcTimestamp: string;
  details: Record<string, unknown>;
}

export interface ChatMessage {
  id: number;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  body: string;
  sentAt: string;
}

export interface NotificationItem {
  id: number;
  channel: string;
  type: string;
  title: string;
  message: string;
  relatedId: string | null;
  deliveryStatus: string;
  isRead: boolean;
  createdAt: string;
}

export interface DirectoriesPayload {
  hospitals: Hospital[];
  doctors: Doctor[];
  bloodDonors: BloodDonor[];
  bloodBanks: BloodBank[];
  ambulances: Ambulance[];
  pharmacies: Pharmacy[];
  disasters: DisasterEvent[];
  shelters: EmergencyShelter[];
  volunteerTasks: VolunteerTask[];
}
