import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { medicalProfiles, users } from './schema.ts';

export type SafeDbUser = Omit<typeof users.$inferSelect, 'passwordHash'>;

export function sanitizeUser(row: typeof users.$inferSelect): SafeDbUser {
  const { passwordHash: _omitted, ...safe } = row;
  return safe;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  fullName?: string,
  preferredRole?: string
): Promise<SafeDbUser> {
  try {
    const safeEmail = (email || `${uid}@lifelinebd.org`).toLowerCase().trim();
    const displayName = fullName || safeEmail.split('@')[0] || 'LifeLine User';
    const isOwnerAdmin = safeEmail === 'masudrana33666@gmail.com';
    const initialRole = isOwnerAdmin ? 'SUPER_ADMIN' : preferredRole || 'GENERAL_USER';
    const initialRoles = isOwnerAdmin
      ? ['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'GENERAL_USER']
      : initialRole === 'GENERAL_USER'
        ? ['GENERAL_USER', 'BLOOD_DONOR']
        : [initialRole, 'GENERAL_USER'];

    const existingRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    let userRow: typeof users.$inferSelect;

    if (existingRows[0]) {
      const [updated] = await db
        .update(users)
        .set({
          email: safeEmail,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      userRow = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid,
          email: safeEmail,
          fullName: displayName,
          activeRole: initialRole,
          rolesJson: initialRoles,
          verificationStatus: isOwnerAdmin ? 'VERIFIED' : 'UNVERIFIED',
        })
        .returning();
      userRow = created;
    }

    await db
      .insert(medicalProfiles)
      .values({
        userId: userRow.id,
        bloodGroup: userRow.bloodGroup || 'O+',
      })
      .onConflictDoNothing({ target: medicalProfiles.userId });

    return sanitizeUser(userRow);
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<SafeDbUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ? sanitizeUser(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Failed to fetch user profile.', { cause: error });
  }
}
