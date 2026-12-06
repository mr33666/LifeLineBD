import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  ambulances,
  appointments,
  auditLogs,
  bloodBanks,
  bloodDonors,
  bloodRequests,
  chatMessages,
  disasterEvents,
  doctors,
  emergencyContacts,
  emergencyRequests,
  emergencyShelters,
  emergencyStatusHistory,
  geofences,
  hospitals,
  locationHistory,
  locationSharingSessions,
  medicalProfiles,
  medicalRecords,
  medicationReminders,
  notifications,
  payments,
  pharmacies,
  trips,
  userSessions,
  users,
  volunteerTasks,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { sanitizeUser } from './src/db/users.ts';
import { hashPassword, signSessionToken, verifyPassword } from './src/lib/auth-token.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { runEmergencyAiAssist } from './src/services/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALL_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'OPERATOR',
  'HOSPITAL_ADMIN',
  'DOCTOR',
  'PHARMACY_ADMIN',
  'AMBULANCE_DRIVER',
  'EMERGENCY_DRIVER',
  'BLOOD_DONOR',
  'VOLUNTEER',
  'FAMILY_MEMBER',
  'GENERAL_USER',
] as const;

const BLOOD_COMPATIBLE_DONORS: Record<string, string[]> = {
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'A-': ['A-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'AB+': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  'AB-': ['A-', 'B-', 'AB-', 'O-'],
  'O+': ['O+', 'O-'],
  'O-': ['O-'],
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

async function logAudit(params: {
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetTable: string;
  targetId: string;
  reason?: string;
  detailsJson?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      targetTable: params.targetTable,
      targetId: params.targetId,
      reason: params.reason || '',
      detailsJson: params.detailsJson || {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<WebSocket>();

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(JSON.stringify({ type: 'ws:connected', timestamp: new Date().toISOString() }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; payload?: unknown };
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });
  });

  const broadcast = (event: string, payload: unknown) => {
    const frame = JSON.stringify({ type: event, payload, timestamp: new Date().toISOString() });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(frame);
      }
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'lifeline-bangladesh', utcTime: new Date().toISOString() });
  });

  // Public + optional-auth directory endpoint with spatial distance sorting
  app.get('/api/directories', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const lat = Number(req.query.lat) || 23.7509;
      const lng = Number(req.query.lng) || 90.3911;
      const bloodFilter = typeof req.query.bloodGroup === 'string' ? req.query.bloodGroup : '';

      const [
        hospitalRows,
        doctorRows,
        donorRows,
        bankRows,
        ambulanceRows,
        pharmacyRows,
        disasterRows,
        shelterRows,
        taskRows,
      ] = await Promise.all([
        db.select().from(hospitals),
        db.select().from(doctors),
        db.select().from(bloodDonors),
        db.select().from(bloodBanks),
        db.select().from(ambulances),
        db.select().from(pharmacies),
        db.select().from(disasterEvents).orderBy(desc(disasterEvents.createdAt)),
        db.select().from(emergencyShelters),
        db.select().from(volunteerTasks).orderBy(desc(volunteerTasks.id)),
      ]);

      const nowMs = Date.now();
      const withDistanceHospitals = hospitalRows
        .map((h) => {
          const ageMinutes = Math.round((nowMs - new Date(h.bedUpdatedAt).getTime()) / 60000);
          return {
            ...h,
            distanceKm: haversineKm(lat, lng, h.lat, h.lng),
            dataFresh: ageMinutes <= 120,
            bedDataAgeMinutes: ageMinutes,
          };
        })
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const hospitalMap: Record<number, (typeof withDistanceHospitals)[number]> = {};
      for (const h of withDistanceHospitals) hospitalMap[h.id] = h;

      const enrichedDoctors = doctorRows.map((d) => ({
        ...d,
        hospitalName: hospitalMap[d.hospitalId]?.name || 'Verified Clinic',
        district: hospitalMap[d.hospitalId]?.district || 'Dhaka',
        distanceKm: hospitalMap[d.hospitalId]?.distanceKm ?? 0,
      }));

      const compatibleSet = bloodFilter && BLOOD_COMPATIBLE_DONORS[bloodFilter]
        ? new Set(BLOOD_COMPATIBLE_DONORS[bloodFilter])
        : null;

      const withDistanceDonors = donorRows
        .filter((d) => !compatibleSet || compatibleSet.has(d.bloodGroup))
        .map((d) => ({
          ...d,
          distanceKm: haversineKm(lat, lng, d.lat, d.lng),
          isExactMatch: bloodFilter ? d.bloodGroup === bloodFilter : true,
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const withDistanceBanks = bankRows
        .map((b) => ({
          ...b,
          distanceKm: haversineKm(lat, lng, b.lat, b.lng),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const withDistanceAmbulances = ambulanceRows
        .map((a) => ({
          ...a,
          distanceKm: haversineKm(lat, lng, a.lat, a.lng),
          etaMinutes: Math.max(4, Math.round(haversineKm(lat, lng, a.lat, a.lng) * 3.5 + 3)),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const withDistancePharmacies = pharmacyRows
        .map((p) => ({
          ...p,
          distanceKm: haversineKm(lat, lng, p.lat, p.lng),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      const withDistanceShelters = shelterRows
        .map((s) => ({
          ...s,
          distanceKm: haversineKm(lat, lng, s.lat, s.lng),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);

      res.json({
        hospitals: withDistanceHospitals,
        doctors: enrichedDoctors,
        bloodDonors: withDistanceDonors,
        bloodBanks: withDistanceBanks,
        ambulances: withDistanceAmbulances,
        pharmacies: withDistancePharmacies,
        disasters: disasterRows,
        shelters: withDistanceShelters,
        volunteerTasks: taskRows,
      });
    } catch (error) {
      console.error('Failed to load directories:', error);
      res.status(500).json({ error: 'Unable to load healthcare and emergency directories.' });
    }
  });

  // Current user profile, roles & session tracking
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await db.insert(userSessions).values({
        userId: user.id,
        deviceLabel: req.headers['user-agent']?.slice(0, 60) || 'Web Browser',
        platform: 'Web',
        ipHash: crypto.createHash('sha256').update(req.ip || 'bd').digest('hex').slice(0, 12),
      });
      const [profileRows, sessions] = await Promise.all([
        db.select().from(medicalProfiles).where(eq(medicalProfiles.userId, user.id)).limit(1),
        db.select().from(userSessions).where(eq(userSessions.userId, user.id)).orderBy(desc(userSessions.lastActiveAt)).limit(10),
      ]);
      res.json({
        user,
        medicalProfile: profileRows[0] ?? null,
        sessions,
        availableRoles: ALL_ROLES,
      });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: 'Failed to load user profile.' });
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { fullName, phone, bloodGroup, preferredLang, activeRole, requestRole } = req.body as {
        fullName?: string;
        phone?: string;
        bloodGroup?: string;
        preferredLang?: 'en' | 'bn';
        activeRole?: string;
        requestRole?: string;
      };

      const nextRoles = Array.isArray(user.rolesJson) ? [...user.rolesJson] : ['GENERAL_USER'];
      if (requestRole && ALL_ROLES.includes(requestRole as (typeof ALL_ROLES)[number]) && !nextRoles.includes(requestRole)) {
        nextRoles.push(requestRole);
      }

      const nextActiveRole =
        activeRole && nextRoles.includes(activeRole)
          ? activeRole
          : requestRole && nextRoles.includes(requestRole)
            ? requestRole
            : user.activeRole;

      const [updated] = await db
        .update(users)
        .set({
          fullName: fullName ?? user.fullName,
          phone: phone ?? user.phone,
          bloodGroup: bloodGroup ?? user.bloodGroup,
          preferredLang: preferredLang ?? user.preferredLang,
          activeRole: nextActiveRole,
          rolesJson: nextRoles,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      await logAudit({
        actorUid: user.uid,
        actorName: updated.fullName,
        actorRole: updated.activeRole,
        action: 'PROFILE_UPDATE',
        targetTable: 'users',
        targetId: String(user.id),
        detailsJson: { activeRole: updated.activeRole, preferredLang: updated.preferredLang },
      });

      res.json({ user: updated ? sanitizeUser(updated) : updated });
    } catch (error) {
      console.error('PATCH /api/me failed:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // Role-Based Account Registration & Login (scrypt + signed Bearer token)
  app.post('/api/auth/register', async (req, res) => {
    try {
      await ensureSeeded();
      const {
        email,
        password,
        fullName,
        phone,
        district,
        bloodGroup,
        role,
        credentialRef,
        organizationName,
      } = req.body as {
        email: string;
        password: string;
        fullName: string;
        phone?: string;
        district?: string;
        bloodGroup?: string;
        role?: string;
        credentialRef?: string;
        organizationName?: string;
      };

      const cleanEmail = (email || '').toLowerCase().trim();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ error: 'Valid email address is required.' });
      }
      if (!password || password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (!fullName?.trim()) {
        return res.status(400).json({ error: 'Full name is required.' });
      }

      const existing = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      if (existing.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const requestedRole = ALL_ROLES.includes(role as (typeof ALL_ROLES)[number])
        ? (role as (typeof ALL_ROLES)[number])
        : 'GENERAL_USER';

      let assignedRole = requestedRole;
      if (requestedRole === 'SUPER_ADMIN' || requestedRole === 'ADMIN') {
        const [{ adminCount }] = await db
          .select({ adminCount: count() })
          .from(users)
          .where(eq(users.activeRole, 'SUPER_ADMIN'));
        const isOwner = cleanEmail === 'masudrana33666@gmail.com';
        if (!isOwner && Number(adminCount) > 0) {
          assignedRole = 'OPERATOR';
        }
      }

      const rolesSet = Array.from(new Set([assignedRole, 'GENERAL_USER']));
      const isCitizenRole = ['GENERAL_USER', 'FAMILY_MEMBER', 'BLOOD_DONOR', 'VOLUNTEER'].includes(assignedRole);
      const verificationStatus = isCitizenRole || cleanEmail === 'masudrana33666@gmail.com' ? 'VERIFIED' : 'PENDING_REVIEW';

      const uid = `llbd-${crypto.randomUUID()}`;
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          passwordHash: hashPassword(password),
          fullName: fullName.trim(),
          phone: phone?.trim() || '',
          district: district?.trim() || 'Dhaka',
          bloodGroup: bloodGroup || 'O+',
          activeRole: assignedRole,
          rolesJson: rolesSet,
          credentialRef: credentialRef?.trim() || '',
          organizationName: organizationName?.trim() || '',
          verificationStatus,
          accountStatus: 'ACTIVE',
        })
        .returning();

      await db
        .insert(medicalProfiles)
        .values({
          userId: created.id,
          bloodGroup: created.bloodGroup || 'O+',
        })
        .onConflictDoNothing({ target: medicalProfiles.userId });

      // Provision role-specific directory records when credentials are supplied
      if (assignedRole === 'DOCTOR') {
        const [hosp] = await db.select().from(hospitals).limit(1);
        if (hosp) {
          const bmdcCode = credentialRef?.trim() || `BMDC-A-${Math.floor(50000 + Math.random() * 49000)}`;
          await db
            .insert(doctors)
            .values({
              userId: created.id,
              hospitalId: hosp.id,
              name: created.fullName,
              nameBn: created.fullName,
              bmdcReg: bmdcCode,
              specialization: organizationName?.trim() || 'General & Emergency Medicine',
              qualification: 'MBBS (Registered Physician)',
              chamberSchedule: 'Sat–Thu · 5:00 PM – 9:00 PM',
              experienceYears: 5,
              consultationFeeBdt: 800,
              onlineAvailable: true,
              verifiedStatus: verificationStatus,
            })
            .onConflictDoNothing({ target: doctors.bmdcReg });
        }
      } else if (assignedRole === 'BLOOD_DONOR') {
        await db.insert(bloodDonors).values({
          userId: created.id,
          fullName: created.fullName,
          phone: created.phone || '+880-1700-000000',
          bloodGroup: created.bloodGroup || 'O+',
          district: created.district || 'Dhaka',
          lat: 23.7509,
          lng: 90.3911,
          isAvailable: true,
          verifiedStatus: 'VERIFIED',
        });
      } else if (assignedRole === 'AMBULANCE_DRIVER' || assignedRole === 'EMERGENCY_DRIVER') {
        const plate = credentialRef?.trim() || `DHAKA-METRO-CHHA-${Math.floor(10 + Math.random() * 89)}-${Math.floor(1000 + Math.random() * 8999)}`;
        await db
          .insert(ambulances)
          .values({
            driverUid: created.uid,
            driverName: created.fullName,
            driverPhone: created.phone || '+880-1700-000000',
            licenseNo: organizationName?.trim() || `BRTA-${Math.floor(10000 + Math.random() * 89999)}`,
            vehiclePlate: plate,
            vehicleType: assignedRole === 'AMBULANCE_DRIVER' ? 'LIFE_SUPPORT' : 'RESCUE_UNIT',
            isVerifiedAmbulance: assignedRole === 'AMBULANCE_DRIVER',
            hospitalName: 'Dhaka Medical College Hospital',
            district: created.district || 'Dhaka',
            lat: 23.7509,
            lng: 90.3911,
            isOnline: true,
            baseFareBdt: 1500,
            perKmFareBdt: 120,
          })
          .onConflictDoNothing({ target: ambulances.vehiclePlate });
      }

      await logAudit({
        actorUid: created.uid,
        actorName: created.fullName,
        actorRole: created.activeRole,
        action: 'USER_REGISTER',
        targetTable: 'users',
        targetId: String(created.id),
        detailsJson: { assignedRole, district: created.district },
      });

      const token = signSessionToken(created.uid, created.email);
      res.status(201).json({ token, user: sanitizeUser(created) });
    } catch (error) {
      console.error('POST /api/auth/register failed:', error);
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password, expectedRole } = req.body as {
        email: string;
        password: string;
        expectedRole?: string;
      };
      const cleanEmail = (email || '').toLowerCase().trim();
      if (!cleanEmail || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const [userRow] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
      if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (userRow.accountStatus === 'SUSPENDED') {
        return res.status(403).json({ error: 'This account is suspended. Contact LifeLine BD admin.' });
      }

      const roles = Array.isArray(userRow.rolesJson) ? userRow.rolesJson : [userRow.activeRole];
      if (expectedRole && expectedRole !== 'AUTO') {
        if (!roles.includes(expectedRole) && userRow.activeRole !== 'SUPER_ADMIN') {
          return res.status(403).json({
            error: `This account is registered under "${userRow.activeRole}", not "${expectedRole}". Sign in with your registered portal or choose Auto-Detect.`,
          });
        }
        if (userRow.activeRole !== expectedRole && (roles.includes(expectedRole) || userRow.activeRole === 'SUPER_ADMIN')) {
          await db
            .update(users)
            .set({ activeRole: expectedRole, updatedAt: new Date() })
            .where(eq(users.id, userRow.id));
          userRow.activeRole = expectedRole;
        }
      }

      const token = signSessionToken(userRow.uid, userRow.email);
      res.json({ token, user: sanitizeUser(userRow) });
    } catch (error) {
      console.error('POST /api/auth/login failed:', error);
      res.status(500).json({ error: 'Sign-in failed.' });
    }
  });

  app.post('/api/auth/google-role', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { role, credentialRef, organizationName, district, phone } = req.body as {
        role: string;
        credentialRef?: string;
        organizationName?: string;
        district?: string;
        phone?: string;
      };
      if (!ALL_ROLES.includes(role as (typeof ALL_ROLES)[number])) {
        return res.status(400).json({ error: 'Invalid role selected.' });
      }
      let nextRole = role;
      if ((role === 'SUPER_ADMIN' || role === 'ADMIN') && user.email !== 'masudrana33666@gmail.com' && !user.rolesJson.includes(role)) {
        nextRole = 'OPERATOR';
      }
      const nextRoles = Array.from(new Set([...user.rolesJson, nextRole]));
      const [updated] = await db
        .update(users)
        .set({
          activeRole: nextRole,
          rolesJson: nextRoles,
          credentialRef: credentialRef ?? user.credentialRef,
          organizationName: organizationName ?? user.organizationName,
          district: district ?? user.district,
          phone: phone ?? user.phone,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      res.json({ user: sanitizeUser(updated) });
    } catch (error) {
      console.error('POST /api/auth/google-role failed:', error);
      res.status(500).json({ error: 'Failed to assign account role.' });
    }
  });

  // Role-Tailored Portal Summary & Operational Endpoints
  app.get('/api/portal/summary', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = req.dbUser!;
      const [allAppointments, mySos, allSos, allTrips, allDonors, allBanks, allHospitals, allAmbulances, allPharmacies, allBloodReqs] =
        await Promise.all([
          db.select().from(appointments).orderBy(desc(appointments.id)).limit(50),
          db.select().from(emergencyRequests).where(eq(emergencyRequests.userId, user.id)).orderBy(desc(emergencyRequests.createdAt)).limit(20),
          db.select().from(emergencyRequests).where(isNull(emergencyRequests.deletedAt)).orderBy(desc(emergencyRequests.createdAt)).limit(40),
          db.select().from(trips).orderBy(desc(trips.startedAt)).limit(30),
          db.select().from(bloodDonors),
          db.select().from(bloodBanks),
          db.select().from(hospitals),
          db.select().from(ambulances),
          db.select().from(pharmacies),
          db.select().from(bloodRequests).orderBy(desc(bloodRequests.createdAt)).limit(20),
        ]);

      const isClinicalOrAdmin = ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(user.activeRole);
      const isResponderOrStaff = [
        'SUPER_ADMIN',
        'ADMIN',
        'OPERATOR',
        'AMBULANCE_DRIVER',
        'EMERGENCY_DRIVER',
        'HOSPITAL_ADMIN',
        'VOLUNTEER',
        'DOCTOR',
      ].includes(user.activeRole);
      const isDriverOrDispatcher = ['AMBULANCE_DRIVER', 'EMERGENCY_DRIVER', 'HOSPITAL_ADMIN', 'OPERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(
        user.activeRole
      );

      const patientAppointments = allAppointments.filter((a) => a.patientId === user.id);
      const doctorAppointments = isClinicalOrAdmin ? allAppointments : [];
      const myDonor = allDonors.find((d) => d.userId === user.id) || null;
      const myAmbulance = isDriverOrDispatcher
        ? allAmbulances.find((a) => a.driverUid === user.uid) || allAmbulances[0] || null
        : null;
      const managedHospital = ['HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(user.activeRole)
        ? allHospitals.find((h) => user.organizationName && h.name.toLowerCase().includes(user.organizationName.toLowerCase())) ||
          allHospitals[0] ||
          null
        : null;
      const managedPharmacy = ['PHARMACY_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(user.activeRole)
        ? allPharmacies[0] || null
        : null;

      res.json({
        role: user.activeRole,
        patientAppointments,
        doctorAppointments,
        mySos,
        activeNetworkSos: isResponderOrStaff
          ? allSos.filter((s) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(s.status))
          : mySos.filter((s) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(s.status)),
        trips: isDriverOrDispatcher ? allTrips : allTrips.filter((t) => t.patientUid === user.uid),
        myDonor,
        bloodBanks: allBanks,
        bloodRequests: allBloodReqs,
        managedHospital,
        managedAmbulance: myAmbulance,
        managedPharmacy,
      });
    } catch (error) {
      console.error('GET /api/portal/summary failed:', error);
      res.status(500).json({ error: 'Failed to load role workspace.' });
    }
  });

  app.patch('/api/appointments/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const user = req.dbUser!;
      const { status, prescriptionSummary } = req.body as { status: string; prescriptionSummary?: string };
      const [existing] = await db.select().from(appointments).where(eq(appointments.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Appointment not found.' });

      const isProvider = ['DOCTOR', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(user.activeRole);
      if (!isProvider && existing.patientId !== user.id) {
        return res.status(403).json({ error: 'Not authorized to update this appointment.' });
      }

      const [updated] = await db
        .update(appointments)
        .set({
          status: status || existing.status,
          prescriptionSummary: prescriptionSummary ?? existing.prescriptionSummary,
        })
        .where(eq(appointments.id, id))
        .returning();

      if (prescriptionSummary?.trim() && isProvider) {
        await db.insert(medicalRecords).values({
          userId: existing.patientId,
          recordType: 'PRESCRIPTION',
          title: `Consultation Rx — ${existing.doctorName || user.fullName}`,
          providerName: `${user.fullName} (${existing.hospitalName || 'LifeLine BD'})`,
          summary: prescriptionSummary.trim(),
          recordedDate: new Date().toISOString().slice(0, 10),
          visibility: 'OWNER_ONLY',
        });
      }

      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/appointments/:id/status failed:', error);
      res.status(500).json({ error: 'Failed to update appointment.' });
    }
  });

  app.patch(
    '/api/hospitals/:id/capacity',
    requireAuth,
    requireRole('HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'OPERATOR'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const body = req.body as {
          icuBedsAvailable?: number;
          ccuBedsAvailable?: number;
          nicuBedsAvailable?: number;
          burnUnitBedsAvailable?: number;
          generalBedsAvailable?: number;
          erAvailable?: boolean;
          oxygenAvailable?: boolean;
        };
        const [existing] = await db.select().from(hospitals).where(eq(hospitals.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Hospital not found.' });

        const [updated] = await db
          .update(hospitals)
          .set({
            icuBedsAvailable: Math.max(0, Number(body.icuBedsAvailable ?? existing.icuBedsAvailable)),
            ccuBedsAvailable: Math.max(0, Number(body.ccuBedsAvailable ?? existing.ccuBedsAvailable)),
            nicuBedsAvailable: Math.max(0, Number(body.nicuBedsAvailable ?? existing.nicuBedsAvailable)),
            burnUnitBedsAvailable: Math.max(0, Number(body.burnUnitBedsAvailable ?? existing.burnUnitBedsAvailable)),
            generalBedsAvailable: Math.max(0, Number(body.generalBedsAvailable ?? existing.generalBedsAvailable)),
            erAvailable: body.erAvailable ?? existing.erAvailable,
            oxygenAvailable: body.oxygenAvailable ?? existing.oxygenAvailable,
            bedUpdatedAt: new Date(),
          })
          .where(eq(hospitals.id, id))
          .returning();

        await logAudit({
          actorUid: req.dbUser!.uid,
          actorName: req.dbUser!.fullName,
          actorRole: req.dbUser!.activeRole,
          action: 'HOSPITAL_BED_UPDATE',
          targetTable: 'hospitals',
          targetId: String(id),
          detailsJson: { icu: updated.icuBedsAvailable, general: updated.generalBedsAvailable, erAvailable: updated.erAvailable },
        });

        broadcast('directory:updated', { type: 'hospital', id });
        res.json(updated);
      } catch (error) {
        console.error('PATCH /api/hospitals/:id/capacity failed:', error);
        res.status(500).json({ error: 'Failed to update hospital capacity.' });
      }
    }
  );

  app.patch(
    '/api/ambulances/:id/duty',
    requireAuth,
    requireRole('AMBULANCE_DRIVER', 'EMERGENCY_DRIVER', 'HOSPITAL_ADMIN', 'ADMIN', 'SUPER_ADMIN', 'OPERATOR'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const { isOnline, lat, lng } = req.body as { isOnline?: boolean; lat?: number; lng?: number };
        const [existing] = await db.select().from(ambulances).where(eq(ambulances.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Ambulance not found.' });

        const [updated] = await db
          .update(ambulances)
          .set({
            isOnline: isOnline ?? existing.isOnline,
            lat: Number.isFinite(lat) ? Number(lat) : existing.lat,
            lng: Number.isFinite(lng) ? Number(lng) : existing.lng,
            updatedAt: new Date(),
          })
          .where(eq(ambulances.id, id))
          .returning();

        broadcast('directory:updated', { type: 'ambulance', id });
        res.json(updated);
      } catch (error) {
        console.error('PATCH /api/ambulances/:id/duty failed:', error);
        res.status(500).json({ error: 'Failed to update ambulance status.' });
      }
    }
  );

  app.patch('/api/blood-donors/availability', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { isAvailable } = req.body as { isAvailable: boolean };
      const [existing] = await db.select().from(bloodDonors).where(eq(bloodDonors.userId, req.dbUser!.id)).limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Donor record not found for your account.' });
      }
      const [updated] = await db
        .update(bloodDonors)
        .set({ isAvailable })
        .where(eq(bloodDonors.id, existing.id))
        .returning();
      broadcast('directory:updated', { type: 'donor', id: existing.id });
      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/blood-donors/availability failed:', error);
      res.status(500).json({ error: 'Failed to update availability.' });
    }
  });

  app.patch(
    '/api/pharmacies/:id/stock',
    requireAuth,
    requireRole('PHARMACY_ADMIN', 'ADMIN', 'SUPER_ADMIN'),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const { isOpen24h, medicinesJson } = req.body as {
          isOpen24h?: boolean;
          medicinesJson?: Array<{ name: string; generic: string; priceBdt: number; inStock: boolean; rxRequired: boolean }>;
        };
        const [existing] = await db.select().from(pharmacies).where(eq(pharmacies.id, id)).limit(1);
        if (!existing) return res.status(404).json({ error: 'Pharmacy not found.' });

        const [updated] = await db
          .update(pharmacies)
          .set({
            isOpen24h: isOpen24h ?? existing.isOpen24h,
            medicinesJson: medicinesJson ?? existing.medicinesJson,
            updatedAt: new Date(),
          })
          .where(eq(pharmacies.id, id))
          .returning();
        broadcast('directory:updated', { type: 'pharmacy', id });
        res.json(updated);
      } catch (error) {
        console.error('PATCH /api/pharmacies/:id/stock failed:', error);
        res.status(500).json({ error: 'Failed to update pharmacy stock.' });
      }
    }
  );

  app.post('/api/sessions/revoke', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { sessionId } = req.body as { sessionId: number };
      await db
        .update(userSessions)
        .set({ isActive: false })
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, user.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Revoke session failed:', error);
      res.status(500).json({ error: 'Failed to revoke session.' });
    }
  });

  // Emergency Contacts & Family Circle
  app.get('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(emergencyContacts)
        .where(eq(emergencyContacts.userId, req.dbUser!.id))
        .orderBy(desc(emergencyContacts.id));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/contacts failed:', error);
      res.status(500).json({ error: 'Failed to load emergency contacts.' });
    }
  });

  app.post('/api/contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { name, relationship, phone, notifyOnSos, shareLocation, shareMedical } = req.body as {
        name: string;
        relationship: string;
        phone: string;
        notifyOnSos?: boolean;
        shareLocation?: boolean;
        shareMedical?: boolean;
      };
      if (!name?.trim() || !phone?.trim()) {
        return res.status(400).json({ error: 'Name and phone number are required.' });
      }
      const [created] = await db
        .insert(emergencyContacts)
        .values({
          userId: req.dbUser!.id,
          name: name.trim(),
          relationship: relationship || 'Family',
          phone: phone.trim(),
          isVerified: true,
          notifyOnSos: notifyOnSos ?? true,
          shareLocation: shareLocation ?? true,
          shareMedical: shareMedical ?? false,
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/contacts failed:', error);
      res.status(500).json({ error: 'Failed to save emergency contact.' });
    }
  });

  app.delete('/api/contacts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .delete(emergencyContacts)
        .where(and(eq(emergencyContacts.id, id), eq(emergencyContacts.userId, req.dbUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/contacts failed:', error);
      res.status(500).json({ error: 'Failed to remove emergency contact.' });
    }
  });

  // Medical Profile, Records (soft-delete + restore), and Medication Reminders
  app.get('/api/medical-profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [profile] = await db
        .select()
        .from(medicalProfiles)
        .where(eq(medicalProfiles.userId, req.dbUser!.id))
        .limit(1);
      res.json(profile ?? null);
    } catch (error) {
      console.error('GET /api/medical-profile failed:', error);
      res.status(500).json({ error: 'Failed to load medical profile.' });
    }
  });

  app.put('/api/medical-profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const body = req.body as {
        bloodGroup?: string;
        allergies?: string;
        conditions?: string;
        medications?: string;
        vaccinations?: string;
        emergencyNotes?: string;
        consentShareWithResponders?: boolean;
      };
      const [updated] = await db
        .insert(medicalProfiles)
        .values({
          userId: user.id,
          bloodGroup: body.bloodGroup || user.bloodGroup || 'O+',
          allergies: body.allergies || 'None recorded',
          conditions: body.conditions || 'None recorded',
          medications: body.medications || 'None recorded',
          vaccinations: body.vaccinations || 'Standard immunization',
          emergencyNotes: body.emergencyNotes || '',
          consentShareWithResponders: body.consentShareWithResponders ?? true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: medicalProfiles.userId,
          set: {
            bloodGroup: body.bloodGroup || 'O+',
            allergies: body.allergies || 'None recorded',
            conditions: body.conditions || 'None recorded',
            medications: body.medications || 'None recorded',
            vaccinations: body.vaccinations || 'Standard immunization',
            emergencyNotes: body.emergencyNotes || '',
            consentShareWithResponders: body.consentShareWithResponders ?? true,
            updatedAt: new Date(),
          },
        })
        .returning();
      res.json(updated);
    } catch (error) {
      console.error('PUT /api/medical-profile failed:', error);
      res.status(500).json({ error: 'Failed to update medical profile.' });
    }
  });

  app.get('/api/medical-records', requireAuth, async (req: AuthRequest, res) => {
    try {
      const includeDeleted = req.query.includeDeleted === 'true';
      const rows = await db
        .select()
        .from(medicalRecords)
        .where(
          includeDeleted
            ? eq(medicalRecords.userId, req.dbUser!.id)
            : and(eq(medicalRecords.userId, req.dbUser!.id), isNull(medicalRecords.deletedAt))
        )
        .orderBy(desc(medicalRecords.id));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/medical-records failed:', error);
      res.status(500).json({ error: 'Failed to load medical records.' });
    }
  });

  app.post('/api/medical-records', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { recordType, title, providerName, summary, recordedDate, visibility } = req.body as {
        recordType: string;
        title: string;
        providerName: string;
        summary: string;
        recordedDate: string;
        visibility?: string;
      };
      if (!title?.trim()) {
        return res.status(400).json({ error: 'Record title is required.' });
      }
      const [created] = await db
        .insert(medicalRecords)
        .values({
          userId: req.dbUser!.id,
          recordType: recordType || 'DIAGNOSTIC',
          title: title.trim(),
          providerName: providerName?.trim() || 'Self Uploaded',
          summary: summary?.trim() || '',
          recordedDate: recordedDate || new Date().toISOString().slice(0, 10),
          visibility: visibility || 'OWNER_ONLY',
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/medical-records failed:', error);
      res.status(500).json({ error: 'Failed to add medical record.' });
    }
  });

  app.delete('/api/medical-records/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .update(medicalRecords)
        .set({ deletedAt: new Date() })
        .where(and(eq(medicalRecords.id, id), eq(medicalRecords.userId, req.dbUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/medical-records failed:', error);
      res.status(500).json({ error: 'Failed to archive medical record.' });
    }
  });

  app.post('/api/medical-records/:id/restore', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .update(medicalRecords)
        .set({ deletedAt: null })
        .where(and(eq(medicalRecords.id, id), eq(medicalRecords.userId, req.dbUser!.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Restore medical record failed:', error);
      res.status(500).json({ error: 'Failed to restore medical record.' });
    }
  });

  app.get('/api/medications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(medicationReminders)
        .where(eq(medicationReminders.userId, req.dbUser!.id))
        .orderBy(desc(medicationReminders.id));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/medications failed:', error);
      res.status(500).json({ error: 'Failed to load medication reminders.' });
    }
  });

  app.post('/api/medications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { medicineName, dosage, scheduleTime, refillDate } = req.body as {
        medicineName: string;
        dosage: string;
        scheduleTime: string;
        refillDate: string;
      };
      if (!medicineName?.trim()) {
        return res.status(400).json({ error: 'Medicine name is required.' });
      }
      const [created] = await db
        .insert(medicationReminders)
        .values({
          userId: req.dbUser!.id,
          medicineName: medicineName.trim(),
          dosage: dosage?.trim() || '1 tablet',
          scheduleTime: scheduleTime || '08:00',
          refillDate: refillDate || new Date().toISOString().slice(0, 10),
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/medications failed:', error);
      res.status(500).json({ error: 'Failed to save medication reminder.' });
    }
  });

  app.patch('/api/medications/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { isActive } = req.body as { isActive: boolean };
      const [updated] = await db
        .update(medicationReminders)
        .set({ isActive })
        .where(and(eq(medicationReminders.id, id), eq(medicationReminders.userId, req.dbUser!.id)))
        .returning();
      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/medications failed:', error);
      res.status(500).json({ error: 'Failed to update medication reminder.' });
    }
  });

  // Live Location, History, Expiring Share Links & Geofences
  app.post('/api/location/update', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { lat, lng, accuracyM, address, source, sosId } = req.body as {
        lat: number;
        lng: number;
        accuracyM?: number;
        address?: string;
        source?: string;
        sosId?: number;
      };
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return res.status(400).json({ error: 'Valid GPS coordinates are required.' });
      }
      const [entry] = await db
        .insert(locationHistory)
        .values({
          userId: user.id,
          lat,
          lng,
          accuracyM: accuracyM ?? 20,
          address: address || 'Dhaka, Bangladesh',
          source: source || 'GPS',
          sosId: sosId ?? null,
        })
        .returning();

      broadcast('location:update', {
        uid: user.uid,
        fullName: user.fullName,
        lat,
        lng,
        accuracyM: entry.accuracyM,
        address: entry.address,
        sosId: entry.sosId,
        recordedAt: entry.recordedAt,
      });

      res.status(201).json(entry);
    } catch (error) {
      console.error('POST /api/location/update failed:', error);
      res.status(500).json({ error: 'Failed to record live location.' });
    }
  });

  app.get('/api/location/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(locationHistory)
        .where(eq(locationHistory.userId, req.dbUser!.id))
        .orderBy(desc(locationHistory.recordedAt))
        .limit(50);
      res.json(rows);
    } catch (error) {
      console.error('GET /api/location/history failed:', error);
      res.status(500).json({ error: 'Failed to load location history.' });
    }
  });

  app.post('/api/location/share', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { sosId, durationMinutes } = req.body as { sosId?: number; durationMinutes?: number };
      const token = `LLBD-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(Date.now() + (durationMinutes || 60) * 60 * 1000);
      const [session] = await db
        .insert(locationSharingSessions)
        .values({
          userId: user.id,
          shareToken: token,
          sosId: sosId ?? null,
          isActive: true,
          expiresAt,
        })
        .returning();
      res.status(201).json(session);
    } catch (error) {
      console.error('POST /api/location/share failed:', error);
      res.status(500).json({ error: 'Failed to create temporary tracking link.' });
    }
  });

  app.post('/api/location/share/stop', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(locationSharingSessions)
        .set({ isActive: false, endedAt: new Date() })
        .where(and(eq(locationSharingSessions.userId, req.dbUser!.id), eq(locationSharingSessions.isActive, true)));
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/location/share/stop failed:', error);
      res.status(500).json({ error: 'Failed to stop location sharing.' });
    }
  });

  app.get('/api/location/share/:token', async (req, res) => {
    try {
      const [session] = await db
        .select()
        .from(locationSharingSessions)
        .where(eq(locationSharingSessions.shareToken, req.params.token))
        .limit(1);
      if (!session || !session.isActive || new Date(session.expiresAt).getTime() < Date.now()) {
        return res.status(404).json({ error: 'Tracking link expired or revoked.' });
      }
      const [latestLoc] = await db
        .select()
        .from(locationHistory)
        .where(eq(locationHistory.userId, session.userId))
        .orderBy(desc(locationHistory.recordedAt))
        .limit(1);
      res.json({ session, latestLocation: latestLoc ?? null });
    } catch (error) {
      console.error('GET /api/location/share/:token failed:', error);
      res.status(500).json({ error: 'Failed to verify tracking link.' });
    }
  });

  app.get('/api/geofences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(geofences)
        .where(eq(geofences.userId, req.dbUser!.id))
        .orderBy(desc(geofences.id));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/geofences failed:', error);
      res.status(500).json({ error: 'Failed to load geofences.' });
    }
  });

  app.post('/api/geofences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { name, zoneType, lat, lng, radiusM } = req.body as {
        name: string;
        zoneType: string;
        lat: number;
        lng: number;
        radiusM: number;
      };
      const [created] = await db
        .insert(geofences)
        .values({
          userId: req.dbUser!.id,
          name: name || 'Family Safe Zone',
          zoneType: zoneType || 'SAFE_ZONE',
          lat,
          lng,
          radiusM: radiusM || 500,
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/geofences failed:', error);
      res.status(500).json({ error: 'Failed to create geofence.' });
    }
  });

  // Emergency SOS Management & Lifecycle Timeline
  app.get('/api/sos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const isOperatorOrAdmin = [
        'SUPER_ADMIN',
        'ADMIN',
        'OPERATOR',
        'AMBULANCE_DRIVER',
        'EMERGENCY_DRIVER',
        'HOSPITAL_ADMIN',
        'VOLUNTEER',
        'DOCTOR',
      ].includes(user.activeRole);

      const rows = await db
        .select()
        .from(emergencyRequests)
        .where(
          isOperatorOrAdmin
            ? isNull(emergencyRequests.deletedAt)
            : and(eq(emergencyRequests.userId, user.id), isNull(emergencyRequests.deletedAt))
        )
        .orderBy(desc(emergencyRequests.createdAt))
        .limit(50);

      const historyRows = await db
        .select()
        .from(emergencyStatusHistory)
        .orderBy(desc(emergencyStatusHistory.changedAt))
        .limit(200);

      const historyByReq: Record<number, typeof historyRows> = {};
      for (const h of historyRows) {
        if (!historyByReq[h.requestId]) historyByReq[h.requestId] = [];
        historyByReq[h.requestId].push(h);
      }

      res.json(
        rows.map((r) => ({
          ...r,
          timeline: historyByReq[r.id] || [],
        }))
      );
    } catch (error) {
      console.error('GET /api/sos failed:', error);
      res.status(500).json({ error: 'Failed to load emergency requests.' });
    }
  });

  app.post('/api/sos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { category, priority, lat, lng, address, description, accuracyM } = req.body as {
        category: string;
        priority?: string;
        lat: number;
        lng: number;
        address?: string;
        description?: string;
        accuracyM?: number;
      };

      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return res.status(400).json({ error: 'Valid emergency location coordinates are required.' });
      }

      const code = `SOS-BD-${Math.floor(100000 + Math.random() * 900000)}`;
      const [created] = await db
        .insert(emergencyRequests)
        .values({
          code,
          userId: user.id,
          requesterName: user.fullName,
          requesterPhone: user.phone || 'Not provided',
          category: category || 'MEDICAL',
          priority: priority || 'CRITICAL',
          status: 'CREATED',
          lat,
          lng,
          address: address || `Lat ${lat.toFixed(4)}, Lng ${lng.toFixed(4)}`,
          description: description?.trim() || 'Immediate emergency assistance requested.',
        })
        .returning();

      await db.insert(emergencyStatusHistory).values({
        requestId: created.id,
        fromStatus: 'NONE',
        toStatus: 'CREATED',
        changedByUid: user.uid,
        changedByName: user.fullName,
        reason: 'SOS request initiated by user',
      });

      await db.insert(locationHistory).values({
        userId: user.id,
        lat,
        lng,
        accuracyM: accuracyM ?? 25,
        address: created.address,
        source: 'SOS',
        sosId: created.id,
      });

      const shareToken = `SOS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      await db.insert(locationSharingSessions).values({
        userId: user.id,
        shareToken,
        sosId: created.id,
        isActive: true,
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      });

      const contacts = await db
        .select()
        .from(emergencyContacts)
        .where(eq(emergencyContacts.userId, user.id));

      if (contacts.length > 0) {
        await db.insert(notifications).values({
          recipientUid: user.uid,
          channel: 'SMS',
          type: 'SOS_CONTACT_ALERT',
          title: `Emergency Contacts Alerted (${contacts.length})`,
          message: `Notified ${contacts.map((c) => c.name).join(', ')} with live tracking token ${shareToken}.`,
          relatedId: created.code,
          deliveryStatus: 'DELIVERED',
        });
      }

      broadcast('sos:created', { ...created, shareToken });
      res.status(201).json({ ...created, shareToken });
    } catch (error) {
      console.error('POST /api/sos failed:', error);
      res.status(500).json({ error: 'Failed to create emergency SOS request.' });
    }
  });

  app.patch('/api/sos/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const user = req.dbUser!;
      const { status, reason, assignedResponderName, assignedVehiclePlate } = req.body as {
        status: string;
        reason?: string;
        assignedResponderName?: string;
        assignedVehiclePlate?: string;
      };

      const [existing] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, id))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Emergency request not found.' });
      }
      const allowedSosStatuses = ['CREATED', 'VERIFIED', 'ASSIGNED', 'DISPATCHED', 'EN_ROUTE', 'ARRIVED', 'COMPLETED', 'CANCELLED', 'REJECTED'];
      if (!allowedSosStatuses.includes(status)) {
        return res.status(400).json({ error: 'Invalid emergency status.' });
      }
      const isResponder = [
        'SUPER_ADMIN',
        'ADMIN',
        'OPERATOR',
        'AMBULANCE_DRIVER',
        'EMERGENCY_DRIVER',
        'HOSPITAL_ADMIN',
        'VOLUNTEER',
        'DOCTOR',
      ].includes(user.activeRole);
      if (existing.userId !== user.id && !isResponder) {
        return res.status(403).json({ error: 'Not authorized to update this emergency request.' });
      }

      const [updated] = await db
        .update(emergencyRequests)
        .set({
          status,
          assignedResponderName: assignedResponderName ?? existing.assignedResponderName,
          assignedVehiclePlate: assignedVehiclePlate ?? existing.assignedVehiclePlate,
          cancelReason: status === 'CANCELLED' || status === 'REJECTED' ? reason || 'Cancelled' : existing.cancelReason,
          updatedAt: new Date(),
        })
        .where(eq(emergencyRequests.id, id))
        .returning();

      await db.insert(emergencyStatusHistory).values({
        requestId: id,
        fromStatus: existing.status,
        toStatus: status,
        changedByUid: user.uid,
        changedByName: user.fullName,
        reason: reason || `Status updated to ${status}`,
      });

      await logAudit({
        actorUid: user.uid,
        actorName: user.fullName,
        actorRole: user.activeRole,
        action: 'SOS_STATUS_CHANGE',
        targetTable: 'emergency_requests',
        targetId: existing.code,
        reason,
        detailsJson: { from: existing.status, to: status },
      });

      broadcast('sos:updated', updated);
      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/sos/:id/status failed:', error);
      res.status(500).json({ error: 'Failed to update emergency status.' });
    }
  });

  app.post('/api/sos/:id/feedback', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { rating, comment } = req.body as { rating: number; comment?: string };
      const [updated] = await db
        .update(emergencyRequests)
        .set({
          feedbackRating: Math.min(5, Math.max(1, Number(rating) || 5)),
          feedbackComment: comment || '',
          updatedAt: new Date(),
        })
        .where(and(eq(emergencyRequests.id, id), eq(emergencyRequests.userId, req.dbUser!.id)))
        .returning();
      res.json(updated);
    } catch (error) {
      console.error('POST /api/sos/:id/feedback failed:', error);
      res.status(500).json({ error: 'Failed to submit feedback.' });
    }
  });

  // Doctor Appointments
  app.get('/api/appointments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(appointments)
        .where(eq(appointments.patientId, req.dbUser!.id))
        .orderBy(desc(appointments.id));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/appointments failed:', error);
      res.status(500).json({ error: 'Failed to load appointments.' });
    }
  });

  app.post('/api/appointments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { doctorId, hospitalId, mode, scheduledAt, notes } = req.body as {
        doctorId: number;
        hospitalId: number;
        mode: string;
        scheduledAt: string;
        notes?: string;
      };
      const [doc] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
      const [hosp] = await db.select().from(hospitals).where(eq(hospitals.id, hospitalId)).limit(1);
      const [created] = await db
        .insert(appointments)
        .values({
          patientId: user.id,
          patientName: user.fullName,
          doctorId,
          doctorName: doc?.name || 'Verified Specialist',
          hospitalId,
          hospitalName: hosp?.name || 'Verified Hospital',
          mode: mode || 'IN_PERSON',
          scheduledAt: scheduledAt || new Date(Date.now() + 86400000).toISOString().slice(0, 16),
          status: 'CONFIRMED',
          notes: notes || '',
        })
        .returning();

      if (doc) {
        await db.insert(payments).values({
          invoiceNo: `INV-DOC-${Date.now()}`,
          userId: user.id,
          refType: 'CONSULTATION',
          refId: String(created.id),
          amountBdt: doc.consultationFeeBdt,
          method: 'BKASH',
          status: 'PAID',
        });
      }

      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/appointments failed:', error);
      res.status(500).json({ error: 'Failed to book appointment.' });
    }
  });

  // Blood Donors & Requests
  app.get('/api/blood-requests', optionalAuth, async (_req, res) => {
    try {
      const rows = await db.select().from(bloodRequests).orderBy(desc(bloodRequests.createdAt)).limit(30);
      res.json(rows);
    } catch (error) {
      console.error('GET /api/blood-requests failed:', error);
      res.status(500).json({ error: 'Failed to load blood requests.' });
    }
  });

  app.post('/api/blood-requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { patientName, bloodGroup, unitsNeeded, hospitalName, district, lat, lng, urgency } = req.body as {
        patientName: string;
        bloodGroup: string;
        unitsNeeded: number;
        hospitalName: string;
        district: string;
        lat: number;
        lng: number;
        urgency?: string;
      };
      const [created] = await db
        .insert(bloodRequests)
        .values({
          code: `BLD-BD-${Math.floor(10000 + Math.random() * 90000)}`,
          requesterId: user.id,
          patientName: patientName || user.fullName,
          bloodGroup,
          unitsNeeded: unitsNeeded || 1,
          hospitalName: hospitalName || 'Dhaka Medical College Hospital',
          district: district || 'Dhaka',
          lat: lat || 23.7258,
          lng: lng || 90.3976,
          urgency: urgency || 'URGENT',
          status: 'OPEN',
        })
        .returning();

      broadcast('blood:alert', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/blood-requests failed:', error);
      res.status(500).json({ error: 'Failed to create blood request.' });
    }
  });

  app.post('/api/blood-donors/register', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { bloodGroup, district, lat, lng, phone } = req.body as {
        bloodGroup: string;
        district: string;
        lat: number;
        lng: number;
        phone: string;
      };
      const [created] = await db
        .insert(bloodDonors)
        .values({
          userId: user.id,
          fullName: user.fullName,
          phone: phone || user.phone || '+880-1700-000000',
          bloodGroup: bloodGroup || user.bloodGroup || 'O+',
          district: district || 'Dhaka',
          lat: lat || 23.7509,
          lng: lng || 90.3911,
          isAvailable: true,
          verifiedStatus: 'VERIFIED',
        })
        .returning();
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/blood-donors/register failed:', error);
      res.status(500).json({ error: 'Failed to register blood donor.' });
    }
  });

  app.patch('/api/blood-requests/:id/respond', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(bloodRequests)
        .set({
          status: 'MATCHED',
          matchedDonorName: req.dbUser!.fullName,
        })
        .where(eq(bloodRequests.id, id))
        .returning();
      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/blood-requests/:id/respond failed:', error);
      res.status(500).json({ error: 'Failed to respond to blood request.' });
    }
  });

  // Ambulance Trips
  app.get('/api/trips', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const rows = await db
        .select()
        .from(trips)
        .where(
          ['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'AMBULANCE_DRIVER'].includes(user.activeRole)
            ? undefined
            : eq(trips.patientUid, user.uid)
        )
        .orderBy(desc(trips.startedAt))
        .limit(30);
      res.json(rows);
    } catch (error) {
      console.error('GET /api/trips failed:', error);
      res.status(500).json({ error: 'Failed to load ambulance trips.' });
    }
  });

  app.post('/api/trips', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { ambulanceId, pickupLat, pickupLng, pickupAddress, destLat, destLng, destAddress, emergencyId } = req.body as {
        ambulanceId: number;
        pickupLat: number;
        pickupLng: number;
        pickupAddress: string;
        destLat: number;
        destLng: number;
        destAddress: string;
        emergencyId?: number;
      };
      const [amb] = await db.select().from(ambulances).where(eq(ambulances.id, ambulanceId)).limit(1);
      if (!amb) return res.status(404).json({ error: 'Selected ambulance not found.' });

      const distKm = Math.max(1.2, haversineKm(pickupLat, pickupLng, destLat, destLng));
      const etaMinutes = Math.max(6, Math.round(distKm * 3.8 + 4));
      const fareBdt = amb.baseFareBdt + Math.round(distKm * 120);

      const [created] = await db
        .insert(trips)
        .values({
          code: `TRP-BD-${Math.floor(10000 + Math.random() * 90000)}`,
          emergencyId: emergencyId ?? null,
          patientUid: user.uid,
          ambulanceId: amb.id,
          pickupLat,
          pickupLng,
          pickupAddress: pickupAddress || 'Current Location',
          destLat,
          destLng,
          destAddress: destAddress || amb.hospitalName,
          distanceKm: distKm,
          etaMinutes,
          fareBdt,
          paymentStatus: 'PENDING',
          status: 'EN_ROUTE',
        })
        .returning();

      broadcast('trip:updated', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/trips failed:', error);
      res.status(500).json({ error: 'Failed to dispatch ambulance.' });
    }
  });

  app.patch('/api/trips/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const user = req.dbUser!;
      const { status } = req.body as { status: string };
      if (!['EN_ROUTE', 'ARRIVED', 'COMPLETED', 'CANCELLED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid trip status.' });
      }
      const [existing] = await db.select().from(trips).where(eq(trips.id, id)).limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Trip not found.' });
      }
      const isDispatcherOrDriver = [
        'AMBULANCE_DRIVER',
        'EMERGENCY_DRIVER',
        'HOSPITAL_ADMIN',
        'OPERATOR',
        'ADMIN',
        'SUPER_ADMIN',
      ].includes(user.activeRole);
      if (existing.patientUid !== user.uid && !isDispatcherOrDriver) {
        return res.status(403).json({ error: 'Not authorized to update this trip.' });
      }
      const [updated] = await db
        .update(trips)
        .set({
          status,
          completedAt: status === 'COMPLETED' ? new Date() : null,
          paymentStatus: status === 'COMPLETED' ? 'PAID' : 'PENDING',
        })
        .where(eq(trips.id, id))
        .returning();

      if (updated && status === 'COMPLETED') {
        await db.insert(payments).values({
          invoiceNo: `INV-AMB-${Date.now()}`,
          userId: req.dbUser!.id,
          refType: 'AMBULANCE_TRIP',
          refId: updated.code,
          amountBdt: updated.fareBdt,
          method: 'BKASH',
          status: 'PAID',
        });
      }

      broadcast('trip:updated', updated);
      res.json(updated);
    } catch (error) {
      console.error('PATCH /api/trips/:id/status failed:', error);
      res.status(500).json({ error: 'Failed to update trip status.' });
    }
  });

  // Disaster & Volunteer Actions
  app.post('/api/disasters', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { title, eventType, severity, district, lat, lng, description } = req.body as {
        title: string;
        eventType: string;
        severity?: string;
        district: string;
        lat: number;
        lng: number;
        description: string;
      };
      const [created] = await db
        .insert(disasterEvents)
        .values({
          title: title.trim(),
          titleBn: title.trim(),
          eventType: eventType || 'RESCUE',
          severity: severity || 'HIGH',
          district: district || 'Dhaka',
          lat: lat || 23.7509,
          lng: lng || 90.3911,
          description: description || 'Citizen incident report pending operator verification.',
          isVerified: ['ADMIN', 'SUPER_ADMIN', 'OPERATOR'].includes(req.dbUser!.activeRole),
          status: 'ACTIVE',
        })
        .returning();
      broadcast('disaster:alert', created);
      res.status(201).json(created);
    } catch (error) {
      console.error('POST /api/disasters failed:', error);
      res.status(500).json({ error: 'Failed to submit disaster report.' });
    }
  });

  app.post('/api/volunteer-tasks/:id/claim', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [updated] = await db
        .update(volunteerTasks)
        .set({
          assignedVolunteerName: req.dbUser!.fullName,
          status: 'IN_PROGRESS',
        })
        .where(eq(volunteerTasks.id, id))
        .returning();
      res.json(updated);
    } catch (error) {
      console.error('POST /api/volunteer-tasks/:id/claim failed:', error);
      res.status(500).json({ error: 'Failed to claim volunteer task.' });
    }
  });

  // Real-time Emergency Chat
  app.get('/api/chat/:roomId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.roomId, req.params.roomId))
        .orderBy(chatMessages.sentAt)
        .limit(100);
      res.json(rows);
    } catch (error) {
      console.error('GET /api/chat failed:', error);
      res.status(500).json({ error: 'Failed to load conversation.' });
    }
  });

  app.post('/api/chat/:roomId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { body } = req.body as { body: string };
      if (!body?.trim()) {
        return res.status(400).json({ error: 'Message text is required.' });
      }
      const [msg] = await db
        .insert(chatMessages)
        .values({
          roomId: req.params.roomId,
          senderUid: user.uid,
          senderName: user.fullName,
          senderRole: user.activeRole,
          body: body.trim(),
          readByJson: [user.uid],
        })
        .returning();
      broadcast('chat:message', msg);
      res.status(201).json(msg);
    } catch (error) {
      console.error('POST /api/chat failed:', error);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  // Notifications & Payments
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.recipientUid, req.dbUser!.uid))
        .orderBy(desc(notifications.createdAt))
        .limit(40);
      res.json(rows);
    } catch (error) {
      console.error('GET /api/notifications failed:', error);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, Number(req.params.id)), eq(notifications.recipientUid, req.dbUser!.uid)));
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH /api/notifications/:id/read failed:', error);
      res.status(500).json({ error: 'Failed to mark notification read.' });
    }
  });

  app.get('/api/payments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(payments)
        .where(eq(payments.userId, req.dbUser!.id))
        .orderBy(desc(payments.createdAt));
      res.json(rows);
    } catch (error) {
      console.error('GET /api/payments failed:', error);
      res.status(500).json({ error: 'Failed to load financial records.' });
    }
  });

  // Unified 12-Section Record Center
  app.get('/api/records', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'OPERATOR'].includes(user.activeRole);
      const section = String(req.query.section || 'ALL');
      const query = String(req.query.q || '').toLowerCase();

      const [sosList, locList, tripList, bloodReqList, medList, apptList, hospList, sessList, notifList, payList, auditList] =
        await Promise.all([
          db.select().from(emergencyRequests).where(isAdmin ? undefined : eq(emergencyRequests.userId, user.id)).orderBy(desc(emergencyRequests.createdAt)).limit(50),
          db.select().from(locationHistory).where(eq(locationHistory.userId, user.id)).orderBy(desc(locationHistory.recordedAt)).limit(50),
          db.select().from(trips).where(isAdmin ? undefined : eq(trips.patientUid, user.uid)).orderBy(desc(trips.startedAt)).limit(50),
          db.select().from(bloodRequests).orderBy(desc(bloodRequests.createdAt)).limit(50),
          db.select().from(medicalRecords).where(eq(medicalRecords.userId, user.id)).orderBy(desc(medicalRecords.createdAt)).limit(50),
          db.select().from(appointments).where(eq(appointments.patientId, user.id)).orderBy(desc(appointments.createdAt)).limit(50),
          db.select().from(hospitals).limit(50),
          db.select().from(userSessions).where(eq(userSessions.userId, user.id)).orderBy(desc(userSessions.createdAt)).limit(30),
          db.select().from(notifications).where(eq(notifications.recipientUid, user.uid)).orderBy(desc(notifications.createdAt)).limit(50),
          db.select().from(payments).where(eq(payments.userId, user.id)).orderBy(desc(payments.createdAt)).limit(50),
          isAdmin
            ? db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80)
            : db.select().from(auditLogs).where(eq(auditLogs.actorUid, user.uid)).orderBy(desc(auditLogs.createdAt)).limit(40),
        ]);

      type UnifiedRecord = {
        id: string;
        section: string;
        title: string;
        subtitle: string;
        status: string;
        utcTimestamp: string;
        details: Record<string, unknown>;
      };

      const records: UnifiedRecord[] = [
        ...sosList.map((r) => ({
          id: r.code,
          section: 'EMERGENCY',
          title: `${r.category} — ${r.address}`,
          subtitle: `${r.requesterName} · Priority ${r.priority}`,
          status: r.status,
          utcTimestamp: new Date(r.createdAt).toISOString(),
          details: r as unknown as Record<string, unknown>,
        })),
        ...locList.map((l) => ({
          id: `LOC-${l.id}`,
          section: 'LOCATION_HISTORY',
          title: l.address,
          subtitle: `${l.lat.toFixed(5)}, ${l.lng.toFixed(5)} · Accuracy ${Math.round(l.accuracyM)}m (${l.source})`,
          status: l.source,
          utcTimestamp: new Date(l.recordedAt).toISOString(),
          details: l as unknown as Record<string, unknown>,
        })),
        ...tripList.map((t) => ({
          id: t.code,
          section: 'AMBULANCE_TRIPS',
          title: `${t.pickupAddress} → ${t.destAddress}`,
          subtitle: `${t.distanceKm} km · ${t.etaMinutes} min · ৳${t.fareBdt}`,
          status: t.status,
          utcTimestamp: new Date(t.startedAt).toISOString(),
          details: t as unknown as Record<string, unknown>,
        })),
        ...bloodReqList.map((b) => ({
          id: b.code,
          section: 'BLOOD_DONATION',
          title: `${b.bloodGroup} (${b.unitsNeeded} unit) — ${b.hospitalName}`,
          subtitle: `Patient: ${b.patientName} · ${b.district}`,
          status: b.status,
          utcTimestamp: new Date(b.createdAt).toISOString(),
          details: b as unknown as Record<string, unknown>,
        })),
        ...medList.map((m) => ({
          id: `MED-${m.id}`,
          section: 'MEDICAL_RECORDS',
          title: m.title,
          subtitle: `${m.recordType} · ${m.providerName}`,
          status: m.deletedAt ? 'ARCHIVED' : m.visibility,
          utcTimestamp: new Date(m.createdAt).toISOString(),
          details: m as unknown as Record<string, unknown>,
        })),
        ...apptList.map((a) => ({
          id: `APT-${a.id}`,
          section: 'CONSULTATIONS',
          title: `Appointment (${a.mode})`,
          subtitle: `Scheduled ${a.scheduledAt}`,
          status: a.status,
          utcTimestamp: new Date(a.createdAt).toISOString(),
          details: a as unknown as Record<string, unknown>,
        })),
        ...hospList.map((h) => ({
          id: h.regNo,
          section: 'HOSPITALS',
          title: h.name,
          subtitle: `${h.district} · ICU ${h.icuBedsAvailable} · ER ${h.erPhone}`,
          status: h.verifiedStatus,
          utcTimestamp: new Date(h.bedUpdatedAt).toISOString(),
          details: h as unknown as Record<string, unknown>,
        })),
        ...sessList.map((s) => ({
          id: `SES-${s.id}`,
          section: 'USER_ACTIVITY',
          title: s.deviceLabel,
          subtitle: `${s.platform} · IP Hash ${s.ipHash}`,
          status: s.isActive ? 'ACTIVE' : 'REVOKED',
          utcTimestamp: new Date(s.createdAt).toISOString(),
          details: s as unknown as Record<string, unknown>,
        })),
        ...notifList.map((n) => ({
          id: `NTF-${n.id}`,
          section: 'NOTIFICATIONS',
          title: n.title,
          subtitle: `${n.channel} · ${n.message}`,
          status: n.deliveryStatus,
          utcTimestamp: new Date(n.createdAt).toISOString(),
          details: n as unknown as Record<string, unknown>,
        })),
        ...payList.map((p) => ({
          id: p.invoiceNo,
          section: 'PAYMENTS',
          title: `${p.refType} — ৳${p.amountBdt}`,
          subtitle: `${p.method} · Ref ${p.refId}`,
          status: p.status,
          utcTimestamp: new Date(p.createdAt).toISOString(),
          details: p as unknown as Record<string, unknown>,
        })),
        ...auditList.map((au) => ({
          id: `AUD-${au.id}`,
          section: 'SECURITY_AUDIT',
          title: `${au.action} on ${au.targetTable}`,
          subtitle: `${au.actorName} (${au.actorRole}) · ${au.reason || 'System action'}`,
          status: 'LOGGED',
          utcTimestamp: new Date(au.createdAt).toISOString(),
          details: au as unknown as Record<string, unknown>,
        })),
      ];

      const filtered = records.filter((rec) => {
        const matchSection = section === 'ALL' || rec.section === section;
        const matchQuery =
          !query ||
          rec.id.toLowerCase().includes(query) ||
          rec.title.toLowerCase().includes(query) ||
          rec.subtitle.toLowerCase().includes(query) ||
          rec.status.toLowerCase().includes(query);
        return matchSection && matchQuery;
      });

      filtered.sort((a, b) => (a.utcTimestamp < b.utcTimestamp ? 1 : -1));
      res.json({ records: filtered, total: filtered.length });
    } catch (error) {
      console.error('GET /api/records failed:', error);
      res.status(500).json({ error: 'Failed to load Record Center.' });
    }
  });

  // Admin & Super Admin Governance Dashboard
  app.get('/api/admin/overview', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN', 'OPERATOR'), async (_req, res) => {
    try {
      const [allUsers, allHospitals, allDoctors, allDonors, allAmbulances, allSos, allTrips, allBloodReqs, logs] =
        await Promise.all([
          db.select().from(users).orderBy(desc(users.createdAt)),
          db.select().from(hospitals),
          db.select().from(doctors),
          db.select().from(bloodDonors),
          db.select().from(ambulances),
          db.select().from(emergencyRequests).orderBy(desc(emergencyRequests.createdAt)),
          db.select().from(trips).orderBy(desc(trips.startedAt)),
          db.select().from(bloodRequests).orderBy(desc(bloodRequests.createdAt)),
          db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(50),
        ]);

      res.json({
        metrics: {
          totalUsers: allUsers.length,
          totalHospitals: allHospitals.length,
          verifiedDoctors: allDoctors.filter((d) => d.verifiedStatus === 'VERIFIED').length,
          totalBloodDonors: allDonors.length,
          onlineAmbulances: allAmbulances.filter((a) => a.isOnline).length,
          activeSos: allSos.filter((s) => !['COMPLETED', 'CANCELLED', 'REJECTED'].includes(s.status)).length,
          completedSos: allSos.filter((s) => s.status === 'COMPLETED').length,
          activeTrips: allTrips.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length,
          openBloodRequests: allBloodReqs.filter((b) => b.status === 'OPEN').length,
        },
        users: allUsers.map(sanitizeUser),
        auditLogs: logs,
      });
    } catch (error) {
      console.error('GET /api/admin/overview failed:', error);
      res.status(500).json({ error: 'Failed to load admin overview.' });
    }
  });

  app.patch('/api/admin/verify', requireAuth, requireRole('SUPER_ADMIN', 'ADMIN'), async (req: AuthRequest, res) => {
    try {
      const { userId, verificationStatus, accountStatus } = req.body as {
        userId: number;
        verificationStatus?: string;
        accountStatus?: string;
      };
      const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!target) return res.status(404).json({ error: 'User not found.' });

      const [updated] = await db
        .update(users)
        .set({
          verificationStatus: verificationStatus ?? target.verificationStatus,
          accountStatus: accountStatus ?? target.accountStatus,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      await logAudit({
        actorUid: req.dbUser!.uid,
        actorName: req.dbUser!.fullName,
        actorRole: req.dbUser!.activeRole,
        action: 'ADMIN_USER_GOVERNANCE',
        targetTable: 'users',
        targetId: String(userId),
        detailsJson: { verificationStatus: updated.verificationStatus, accountStatus: updated.accountStatus },
      });

      res.json(sanitizeUser(updated));
    } catch (error) {
      console.error('PATCH /api/admin/verify failed:', error);
      res.status(500).json({ error: 'Failed to update user status.' });
    }
  });

  // Gemini Multilingual Emergency Assistant Proxy
  app.post('/api/ai/assist', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { message, language, district } = req.body as {
        message: string;
        language?: 'en' | 'bn';
        district?: string;
      };
      if (!message?.trim()) {
        return res.status(400).json({ error: 'Prompt message is required.' });
      }

      let context: { bloodGroup?: string; allergies?: string; conditions?: string; district?: string } = { district };
      if (req.dbUser) {
        const [profile] = await db
          .select()
          .from(medicalProfiles)
          .where(eq(medicalProfiles.userId, req.dbUser.id))
          .limit(1);
        if (profile) {
          context = {
            ...context,
            bloodGroup: profile.bloodGroup,
            allergies: profile.allergies,
            conditions: profile.conditions,
          };
        }
      }

      const result = await runEmergencyAiAssist({
        message: message.trim(),
        language: language === 'bn' ? 'bn' : 'en',
        context,
      });

      res.json(result);
    } catch (error: unknown) {
      console.error('POST /api/ai/assist failed:', error);
      res.status(500).json({ error: 'AI Emergency Assistant is temporarily unavailable. Call 999 for immediate emergencies.' });
    }
  });

  // Server-side Google Geocoding REST Proxy (avoids CORS CF1)
  app.get('/api/maps/reverse-geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng parameters are required.' });
    }
    const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return res.json({ address: `${lat.toFixed(5)}, ${lng.toFixed(5)} (Bangladesh)`, source: 'coordinates' });
    }
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url);
      if (resp.status === 429) {
        return res.status(429).json({ error: 'RESOURCE_EXHAUSTED' });
      }
      const data = (await resp.json()) as { results?: Array<{ formatted_address?: string }>; status?: string };
      const address = data.results?.[0]?.formatted_address || `${lat.toFixed(5)}, ${lng.toFixed(5)} (Bangladesh)`;
      res.json({ address, status: data.status || 'OK' });
    } catch (error) {
      console.error('Reverse geocode proxy failed:', error);
      res.json({ address: `${lat.toFixed(5)}, ${lng.toFixed(5)} (Bangladesh)`, source: 'fallback' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(3000, '0.0.0.0', () => {
    console.log('LifeLine Bangladesh server running on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Failed to start LifeLine Bangladesh server:', err);
  process.exit(1);
});
