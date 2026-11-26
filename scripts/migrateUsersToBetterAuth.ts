import { Db, ObjectId } from 'mongodb';

export interface MigrationSummary {
  totalLegacyUsers: number;
  uniqueEmails: number;
  duplicateEmailsResolved: number;
  createdUsers: number;
  alreadyPresentUsers: number;
  credentialAccountsCreated: number;
  githubAccountsCreated: number;
  backup?: {
    backedUpAt: string;
    counts: {
      users: number;
      events: number;
      favorites: number;
    };
  } | null;
}

export async function migrateUsersToBetterAuth(db: Db): Promise<MigrationSummary> {
  const legacyUsersCol = db.collection('users');
  const baUsersCol = db.collection('user');
  const baAccountsCol = db.collection('account');

  const legacyUsers = await legacyUsersCol.find({}).toArray();
  const totalLegacyUsers = legacyUsers.length;

  let backupSummary: MigrationSummary['backup'] = null;
  try {
    const backupCol = db.collection('users_migration_backup');
    const existingBackup = await backupCol.findOne({ _id: 'snapshot_v1' as any });
    if (!existingBackup && totalLegacyUsers > 0) {
      const [eventsCount, favoritesCount] = await Promise.all([
        db.collection('events').countDocuments(),
        db.collection('favorites').countDocuments(),
      ]);
      const backedUpAt = new Date().toISOString();
      await backupCol.insertOne({
        _id: 'snapshot_v1' as any,
        backedUpAt,
        counts: {
          users: totalLegacyUsers,
          events: eventsCount,
          favorites: favoritesCount,
        },
        users: legacyUsers.map((u) => ({
          id: u.id || u._id?.toString(),
          email: u.email,
          name: u.name,
          authProvider: u.authProvider || 'credentials',
        })),
      });
      backupSummary = {
        backedUpAt,
        counts: {
          users: totalLegacyUsers,
          events: eventsCount,
          favorites: favoritesCount,
        },
      };
    } else if (existingBackup) {
      backupSummary = {
        backedUpAt: existingBackup.backedUpAt,
        counts: existingBackup.counts,
      };
    }
  } catch (err) {
    console.warn('Backup snapshot note:', err);
  }

  const byEmail = new Map<string, any>();
  for (const doc of legacyUsers) {
    const cleanEmail = typeof doc.email === 'string' ? doc.email.trim().toLowerCase() : '';
    if (!cleanEmail) continue;
    const prev = byEmail.get(cleanEmail);
    if (!prev) {
      byEmail.set(cleanEmail, doc);
    } else {
      // Prefer records with a passwordHash or newer updatedAt
      const prevHasPw = Boolean(prev.passwordHash);
      const nextHasPw = Boolean(doc.passwordHash);
      if (!prevHasPw && nextHasPw) {
        byEmail.set(cleanEmail, doc);
      }
    }
  }

  const uniqueEmails = byEmail.size;
  const duplicateEmailsResolved = Math.max(0, totalLegacyUsers - uniqueEmails);
  let createdUsers = 0;
  let alreadyPresentUsers = 0;
  let credentialAccountsCreated = 0;
  let githubAccountsCreated = 0;

  for (const [email, legacy] of byEmail.entries()) {
    const now = new Date();
    const legacyId = legacy.id || legacy._id?.toString() || `usr-${Date.now()}`;
    let baUser = await baUsersCol.findOne({ email });

    if (!baUser) {
      const _id = new ObjectId();
      await baUsersCol.insertOne({
        _id,
        name: legacy.name || email.split('@')[0],
        email,
        emailVerified: true,
        image:
          legacy.photoURL ||
          'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=400&q=80',
        legacyId,
        accountType: legacy.accountType || 'Standard Volunteer',
        memberSince:
          legacy.memberSince ||
          now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        lastSignedIn: legacy.lastSignedIn || now.toISOString(),
        timeZone: legacy.timeZone || 'UTC',
        createdAt: legacy.createdAt ? new Date(legacy.createdAt) : now,
        updatedAt: now,
      });
      baUser = await baUsersCol.findOne({ _id });
      createdUsers += 1;
    } else {
      alreadyPresentUsers += 1;
      if (!baUser.legacyId) {
        await baUsersCol.updateOne(
          { _id: baUser._id },
          { $set: { legacyId, updatedAt: now } }
        );
      }
    }

    if (!baUser) continue;

    if (typeof legacy.passwordHash === 'string' && legacy.passwordHash.trim()) {
      const existingCred = await baAccountsCol.findOne({
        userId: baUser._id,
        providerId: 'credential',
      });
      if (!existingCred) {
        await baAccountsCol.insertOne({
          _id: new ObjectId(),
          userId: baUser._id,
          accountId: baUser._id.toString(),
          providerId: 'credential',
          password: legacy.passwordHash,
          createdAt: now,
          updatedAt: now,
        });
        credentialAccountsCreated += 1;
      }
    }

    if (legacy.authProvider === 'github' && legacy.githubId) {
      const existingGithub = await baAccountsCol.findOne({
        userId: baUser._id,
        providerId: 'github',
      });
      if (!existingGithub) {
        await baAccountsCol.insertOne({
          _id: new ObjectId(),
          userId: baUser._id,
          accountId: String(legacy.githubId),
          providerId: 'github',
          createdAt: now,
          updatedAt: now,
        });
        githubAccountsCreated += 1;
      }
    }
  }

  return {
    totalLegacyUsers,
    uniqueEmails,
    duplicateEmailsResolved,
    createdUsers,
    alreadyPresentUsers,
    credentialAccountsCreated,
    githubAccountsCreated,
    backup: backupSummary,
  };
}
