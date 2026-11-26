import { Collection, Db, ObjectId } from 'mongodb';
import { connectMongo } from './mongoClient.js';
import { migrateUsersToBetterAuth, MigrationSummary } from '../scripts/migrateUsersToBetterAuth.js';
import { getServerLocalDateString } from '../utils/validation.js';

export interface CommunityEventDoc {
  id: string;
  title: string;
  description: string;
  eventType: string;
  date: string;
  time: string;
  location: string;
  address?: string;
  thumbnail: string;
  creatorEmail: string;
  creatorName: string;
  creatorId: string;
  organizerId?: string;
  capacity?: number;
  joinedUsers: string[];
  participants?: string[];
  whatToBring?: string[];
  impactStatement?: string;
  createdAt: string;
}

export interface UserProfileDoc {
  id: string;
  name: string;
  email: string;
  photoURL: string;
  memberSince: string;
  accountType: 'Standard Volunteer' | 'Community Organizer' | 'Admin';
  lastSignedIn: string;
  timeZone: string;
}

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=400&q=80';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildInitialSeedEvents(): CommunityEventDoc[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'evt-greenwood-cleanup',
      title: 'Dhanmondi Lake Cleanup & Zero-Waste Drive',
      description:
        'Join neighbors, students, and local environmental stewards to clean walkways, sort recyclables, and install awareness signage along the lakeside trail.',
      eventType: 'Cleanup',
      date: getServerLocalDateString(5),
      time: '8:30 AM - 12:30 PM',
      location: 'Dhanmondi Lake Park, Dhaka',
      thumbnail:
        'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 60,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: [
        'Reusable water bottle',
        'Closed-toe shoes and sun hat',
        'Gardening or work gloves if you have a pair',
      ],
      impactStatement:
        'Keeps plastic waste out of urban waterways and revitalizes shared neighborhood green space.',
      createdAt: nowIso,
    },
    {
      id: 'evt-urban-plantation',
      title: 'Mirpur Neighborhood Tree Plantation Campaign',
      description:
        'We are planting 250 native shade and fruit saplings across schoolyards and roadside medians, followed by a brief urban tree care workshop.',
      eventType: 'Plantation',
      date: getServerLocalDateString(9),
      time: '7:30 AM - 11:30 AM',
      location: 'Mirpur 10 Civic Boulevard, Dhaka',
      thumbnail:
        'https://images.unsplash.com/photo-1542601906990-b4d3fb778b09?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 80,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: ['Hat and sunscreen', 'Comfortable outdoor clothing', 'Refillable bottle'],
      impactStatement:
        'Expands urban canopy cover, cools city streets, and supports local biodiversity.',
      createdAt: nowIso,
    },
    {
      id: 'evt-winter-warmth-drive',
      title: 'Winter Clothes & Blanket Distribution Drive',
      description:
        'Help sort, bundle, and distribute warm coats, blankets, and hygiene essentials for unhoused neighbors and low-income families.',
      eventType: 'Donation',
      date: getServerLocalDateString(14),
      time: '10:00 AM - 3:00 PM',
      location: 'Uttara Sector 7 Community Center',
      thumbnail:
        'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 45,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: ['Warm layers', 'Clean donated coats or blankets if available'],
      impactStatement:
        'Delivers direct winter warmth and essential supplies to over 300 vulnerable households.',
      createdAt: nowIso,
    },
    {
      id: 'evt-community-food-pantry',
      title: 'Weekend Food Pantry & Meal Kit Packing',
      description:
        'Team up at the neighborhood pantry to pack balanced dry-ration family kits and fresh produce bags for senior residents.',
      eventType: 'Community',
      date: getServerLocalDateString(18),
      time: '9:00 AM - 1:00 PM',
      location: 'Banani Social Kitchen, Road 11',
      thumbnail:
        'https://images.unsplash.com/photo-1593113646773-028c64a8f1b8?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 40,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: ['Closed-toe shoes', 'Hair tie or cap for food prep station'],
      impactStatement:
        'Provides nutritious weekly groceries to 150 local elders and working families.',
      createdAt: nowIso,
    },
    {
      id: 'evt-youth-stem-mentoring',
      title: 'Youth Coding & Literacy Mentoring Saturday',
      description:
        'Volunteer mentors guide middle-school students through hands-on reading circles, science puzzles, and introductory web literacy.',
      eventType: 'Education',
      date: getServerLocalDateString(24),
      time: '10:30 AM - 2:00 PM',
      location: 'Mohammadpur Public Library Hall',
      thumbnail:
        'https://images.unsplash.com/photo-1577896851231-70ef18881754?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 35,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: ['Notebook and pens', 'Laptop (optional for coding station)'],
      impactStatement:
        'Builds confidence and practical digital literacy for 80 neighborhood students.',
      createdAt: nowIso,
    },
    {
      id: 'evt-neighborhood-health-camp',
      title: 'Free Neighborhood Wellness & Blood Pressure Camp',
      description:
        'Assist medical volunteers with visitor check-in, wellness guides, and preventative health checkups for families and elders.',
      eventType: 'Health',
      date: getServerLocalDateString(30),
      time: '9:00 AM - 2:30 PM',
      location: 'Gulshan Civic Clinic Courtyard',
      thumbnail:
        'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=1200&q=80',
      creatorEmail: 'organizer@uddomi.org',
      creatorName: 'Uddomi Community Hub',
      creatorId: 'org-uddomi-1',
      organizerId: 'org-uddomi-1',
      capacity: 50,
      joinedUsers: ['organizer@uddomi.org'],
      participants: ['organizer@uddomi.org'],
      whatToBring: ['Reusable water bottle', 'Friendly welcoming attitude'],
      impactStatement:
        'Connects underserved residents with free routine screenings and preventative guidance.',
      createdAt: nowIso,
    },
  ];
}

function serializeEvent(doc: any): CommunityEventDoc {
  const joined: string[] = Array.isArray(doc.joinedUsers)
    ? doc.joinedUsers
    : Array.isArray(doc.participants)
    ? doc.participants
    : [];

  return {
    id: String(doc.id || doc._id?.toString() || ''),
    title: String(doc.title || ''),
    description: String(doc.description || ''),
    eventType: String(doc.eventType || 'Community'),
    date: String(doc.date || ''),
    time: String(doc.time || '9:00 AM - 1:00 PM'),
    location: String(doc.location || ''),
    ...(doc.address ? { address: String(doc.address) } : {}),
    thumbnail: String(
      doc.thumbnail ||
        'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=1200&q=80'
    ),
    creatorEmail: String(doc.creatorEmail || '').toLowerCase(),
    creatorName: String(doc.creatorName || 'Community Organizer'),
    creatorId: String(doc.creatorId || doc.organizerId || ''),
    organizerId: String(doc.organizerId || doc.creatorId || ''),
    capacity: typeof doc.capacity === 'number' && doc.capacity > 0 ? doc.capacity : 50,
    joinedUsers: joined,
    whatToBring: Array.isArray(doc.whatToBring) ? doc.whatToBring : [],
    impactStatement: doc.impactStatement ? String(doc.impactStatement) : undefined,
    createdAt: doc.createdAt ? String(doc.createdAt) : new Date().toISOString(),
  };
}

class DatabaseManager {
  private db: Db | null = null;
  private connected = false;
  private connectionError: string | null = null;
  private initialized = false;
  private initPromise: Promise<boolean> | null = null;
  private lastMigrationSummary: MigrationSummary | null = null;

  // In-memory store used only when MongoDB Atlas is unavailable
  private memEvents: CommunityEventDoc[] = buildInitialSeedEvents();
  private memFavorites = new Map<string, Set<string>>();
  private memUsers = new Map<string, UserProfileDoc>();

  async initialize(): Promise<boolean> {
    if (this.initialized && this.connected && this.db) {
      return true;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const state = await connectMongo();
      this.db = state.db;
      this.connected = state.connected;
      this.connectionError = state.error;

      if (this.connected && this.db) {
        try {
          const eventsCol = this.db.collection('events');
          const count = await eventsCol.countDocuments();
          if (count === 0) {
            await eventsCol.insertMany(buildInitialSeedEvents());
          }
          if (!this.lastMigrationSummary) {
            this.lastMigrationSummary = await migrateUsersToBetterAuth(this.db);
          }
          this.initialized = true;
        } catch (err: any) {
          console.warn('Database initialization note:', err?.message || err);
        }
      }
      return this.connected;
    })();

    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  isConnected(): boolean {
    return this.connected && Boolean(this.db);
  }

  getConnectionError(): string | null {
    return this.connectionError;
  }

  getMigrationSummary(): MigrationSummary | null {
    return this.lastMigrationSummary;
  }

  getDb(): Db | null {
    return this.db;
  }

  getEventsCollection(): Collection | null {
    return this.db ? this.db.collection('events') : null;
  }

  getUsersCollection(): Collection | null {
    return this.db ? this.db.collection('users') : null;
  }

  getFavoritesCollection(): Collection | null {
    return this.db ? this.db.collection('favorites') : null;
  }

  private buildEventIdFilter(id: string): Record<string, any> {
    if (ObjectId.isValid(id)) {
      return { $or: [{ id: { $eq: id } }, { _id: new ObjectId(id) }] };
    }
    return { id: { $eq: id } };
  }

  async getEvents(options: {
    limit?: number;
    category?: string;
    search?: string;
    onlyUpcoming?: boolean;
  }): Promise<CommunityEventDoc[]> {
    await this.initialize();

    const today = getServerLocalDateString(0);
    const cleanCategory =
      typeof options.category === 'string' && options.category.trim() && options.category.trim() !== 'All'
        ? options.category.trim()
        : '';
    const cleanSearch = typeof options.search === 'string' ? options.search.trim() : '';
    const onlyUpcoming = options.onlyUpcoming !== false;
    const limit =
      typeof options.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0
        ? Math.min(options.limit, 100)
        : 0;

    if (this.connected && this.db) {
      const filter: Record<string, any> = {};
      if (onlyUpcoming) {
        filter.date = { $gte: today };
      }
      if (cleanCategory) {
        filter.eventType = { $regex: new RegExp(`^${escapeRegex(cleanCategory)}$`, 'i') };
      }
      if (cleanSearch) {
        const searchRegex = new RegExp(escapeRegex(cleanSearch), 'i');
        filter.$or = [
          { title: { $regex: searchRegex } },
          { location: { $regex: searchRegex } },
          { description: { $regex: searchRegex } },
          { eventType: { $regex: searchRegex } },
        ];
      }

      let cursor = this.db.collection('events').find(filter).sort({ date: 1, createdAt: -1 });
      if (limit > 0) {
        cursor = cursor.limit(limit);
      }
      const docs = await cursor.toArray();
      return docs.map(serializeEvent);
    }

    let items = [...this.memEvents];
    if (onlyUpcoming) {
      items = items.filter((e) => e.date >= today);
    }
    if (cleanCategory) {
      const catLower = cleanCategory.toLowerCase();
      items = items.filter((e) => e.eventType.toLowerCase() === catLower);
    }
    if (cleanSearch) {
      const q = cleanSearch.toLowerCase();
      items = items.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.location.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.eventType.toLowerCase().includes(q)
      );
    }
    items.sort((a, b) => a.date.localeCompare(b.date));
    return limit > 0 ? items.slice(0, limit) : items;
  }

  async getEventById(id: string): Promise<CommunityEventDoc | null> {
    await this.initialize();
    if (!id || typeof id !== 'string') return null;

    if (this.connected && this.db) {
      const doc = await this.db.collection('events').findOne(this.buildEventIdFilter(id));
      return doc ? serializeEvent(doc) : null;
    }

    return this.memEvents.find((e) => e.id === id) || null;
  }

  async createEvent(input: Omit<CommunityEventDoc, 'id' | 'createdAt' | 'joinedUsers'>): Promise<CommunityEventDoc> {
    await this.initialize();

    const newEvent: CommunityEventDoc = {
      ...input,
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      creatorEmail: input.creatorEmail.toLowerCase(),
      organizerId: input.organizerId || input.creatorId,
      joinedUsers: [input.creatorEmail.toLowerCase()],
      participants: [input.creatorEmail.toLowerCase()],
      createdAt: new Date().toISOString(),
    };

    if (this.connected && this.db) {
      await this.db.collection('events').insertOne({ ...newEvent });
      return serializeEvent(newEvent);
    }

    this.memEvents.unshift(newEvent);
    return newEvent;
  }

  async updateEvent(id: string, updates: Partial<CommunityEventDoc>): Promise<CommunityEventDoc | null> {
    await this.initialize();

    const safeUpdates: Partial<CommunityEventDoc> = {};
    if (typeof updates.title === 'string') safeUpdates.title = updates.title;
    if (typeof updates.eventType === 'string') safeUpdates.eventType = updates.eventType;
    if (typeof updates.date === 'string') safeUpdates.date = updates.date;
    if (typeof updates.time === 'string') safeUpdates.time = updates.time;
    if (typeof updates.location === 'string') safeUpdates.location = updates.location;
    if (typeof updates.thumbnail === 'string') safeUpdates.thumbnail = updates.thumbnail;
    if (typeof updates.description === 'string') safeUpdates.description = updates.description;
    if (typeof updates.capacity === 'number' && updates.capacity > 0) safeUpdates.capacity = updates.capacity;

    if (this.connected && this.db) {
      const col = this.db.collection('events');
      const filter = this.buildEventIdFilter(id);
      await col.updateOne(filter, { $set: safeUpdates });
      const updated = await col.findOne(filter);
      return updated ? serializeEvent(updated) : null;
    }

    const idx = this.memEvents.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    this.memEvents[idx] = { ...this.memEvents[idx], ...safeUpdates };
    return this.memEvents[idx];
  }

  async deleteEvent(id: string): Promise<boolean> {
    await this.initialize();

    if (this.connected && this.db) {
      const result = await this.db.collection('events').deleteOne(this.buildEventIdFilter(id));
      return result.deletedCount > 0;
    }

    const prevLen = this.memEvents.length;
    this.memEvents = this.memEvents.filter((e) => e.id !== id);
    return this.memEvents.length < prevLen;
  }

  async joinEvent(
    id: string,
    userEmail: string
  ): Promise<{ event?: CommunityEventDoc; error?: string; status?: number }> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();
    const existing = await this.getEventById(id);
    if (!existing) {
      return { error: 'Event not found.', status: 404 };
    }

    const alreadyJoined = existing.joinedUsers.some((e) => e.toLowerCase() === cleanEmail);
    if (!alreadyJoined && existing.capacity && existing.joinedUsers.length >= existing.capacity) {
      return { error: 'This event has reached full volunteer capacity.', status: 400 };
    }

    if (alreadyJoined) {
      return { event: existing };
    }

    if (this.connected && this.db) {
      const col = this.db.collection('events');
      const filter = this.buildEventIdFilter(id);
      await col.updateOne(filter, {
        $addToSet: {
          joinedUsers: cleanEmail,
          participants: cleanEmail,
        },
      });
      const updated = await col.findOne(filter);
      return { event: updated ? serializeEvent(updated) : existing };
    }

    const target = this.memEvents.find((e) => e.id === id);
    if (target) {
      target.joinedUsers = Array.from(new Set([...target.joinedUsers, cleanEmail]));
      target.participants = [...target.joinedUsers];
      return { event: target };
    }
    return { error: 'Event not found.', status: 404 };
  }

  async leaveEvent(id: string, userEmail: string): Promise<CommunityEventDoc | null> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();
    const existing = await this.getEventById(id);
    if (!existing) return null;

    if (this.connected && this.db) {
      const col = this.db.collection('events');
      const filter = this.buildEventIdFilter(id);
      await col.updateOne(filter, {
        $pull: {
          joinedUsers: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') },
          participants: { $regex: new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i') },
        } as any,
      });
      const updated = await col.findOne(filter);
      return updated ? serializeEvent(updated) : null;
    }

    const target = this.memEvents.find((e) => e.id === id);
    if (!target) return null;
    target.joinedUsers = target.joinedUsers.filter((e) => e.toLowerCase() !== cleanEmail);
    target.participants = [...target.joinedUsers];
    return target;
  }

  async getJoinedEvents(userEmail: string): Promise<CommunityEventDoc[]> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();

    if (this.connected && this.db) {
      const emailRegex = new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i');
      const docs = await this.db
        .collection('events')
        .find({
          $or: [{ joinedUsers: emailRegex }, { participants: emailRegex }],
        })
        .sort({ date: 1 })
        .toArray();
      return docs.map(serializeEvent);
    }

    return this.memEvents
      .filter((e) => e.joinedUsers.some((u) => u.toLowerCase() === cleanEmail))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async getManagedEvents(userId: string, userEmail: string): Promise<CommunityEventDoc[]> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();

    if (this.connected && this.db) {
      const emailRegex = new RegExp(`^${escapeRegex(cleanEmail)}$`, 'i');
      const orClauses: Record<string, any>[] = [{ creatorEmail: emailRegex }];
      if (userId) {
        orClauses.push({ creatorId: { $eq: userId } }, { organizerId: { $eq: userId } });
      }
      const docs = await this.db
        .collection('events')
        .find({ $or: orClauses })
        .sort({ date: 1, createdAt: -1 })
        .toArray();
      return docs.map(serializeEvent);
    }

    return this.memEvents
      .filter(
        (e) =>
          e.creatorEmail.toLowerCase() === cleanEmail ||
          (userId && (e.creatorId === userId || e.organizerId === userId))
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async getFavorites(userId: string, userEmail: string): Promise<string[]> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();

    if (this.connected && this.db) {
      const doc = await this.db.collection('favorites').findOne({
        $or: [{ userEmail: { $eq: cleanEmail } }, ...(userId ? [{ userId: { $eq: userId } }] : [])],
      });
      return Array.isArray(doc?.eventIds) ? doc.eventIds.map(String) : [];
    }

    return Array.from(this.memFavorites.get(cleanEmail) || []);
  }

  async toggleFavorite(eventId: string, userId: string, userEmail: string): Promise<{ favorited: boolean }> {
    await this.initialize();
    const cleanEmail = userEmail.trim().toLowerCase();

    if (this.connected && this.db) {
      const col = this.db.collection('favorites');
      const existing = await col.findOne({
        $or: [{ userEmail: { $eq: cleanEmail } }, ...(userId ? [{ userId: { $eq: userId } }] : [])],
      });
      const currentIds: string[] = Array.isArray(existing?.eventIds)
        ? existing.eventIds.map(String)
        : [];
      const exists = currentIds.includes(eventId);
      const nextIds = exists
        ? currentIds.filter((id) => id !== eventId)
        : Array.from(new Set([...currentIds, eventId]));

      if (existing) {
        await col.updateOne(
          { _id: existing._id },
          {
            $set: {
              userId: userId || existing.userId,
              userEmail: cleanEmail,
              eventIds: nextIds,
              updatedAt: new Date().toISOString(),
            },
          }
        );
      } else {
        await col.insertOne({
          userId,
          userEmail: cleanEmail,
          eventIds: nextIds,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }

      return { favorited: !exists };
    }

    const set = this.memFavorites.get(cleanEmail) || new Set<string>();
    const favorited = !set.has(eventId);
    if (favorited) {
      set.add(eventId);
    } else {
      set.delete(eventId);
    }
    this.memFavorites.set(cleanEmail, set);
    return { favorited };
  }

  async updateUserProfile(params: {
    userId: string;
    authUserId?: string;
    email: string;
    name: string;
    photoURL?: string;
  }): Promise<UserProfileDoc> {
    await this.initialize();
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim();
    const cleanPhoto = params.photoURL?.trim() || DEFAULT_AVATAR;
    const now = new Date();
    const fallbackMemberSince = now.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    if (this.connected && this.db) {
      const legacyCol = this.db.collection('users');
      const baUserCol = this.db.collection('user');

      const baFilter =
        params.authUserId && ObjectId.isValid(params.authUserId)
          ? { $or: [{ _id: new ObjectId(params.authUserId) }, { email: { $eq: cleanEmail } }] }
          : { email: { $eq: cleanEmail } };

      const baDoc = await baUserCol.findOne(baFilter);
      if (baDoc) {
        await baUserCol.updateOne(
          { _id: baDoc._id },
          {
            $set: {
              name: cleanName,
              image: cleanPhoto,
              updatedAt: now,
            },
          }
        );
      }

      const existingLegacy = await legacyCol.findOne({ email: { $eq: cleanEmail } });
      if (existingLegacy) {
        await legacyCol.updateOne(
          { _id: existingLegacy._id },
          {
            $set: {
              name: cleanName,
              photoURL: cleanPhoto,
              updatedAt: now.toISOString(),
            },
          }
        );
      } else {
        await legacyCol.insertOne({
          id: params.userId,
          name: cleanName,
          email: cleanEmail,
          photoURL: cleanPhoto,
          accountType: baDoc?.accountType || 'Standard Volunteer',
          memberSince: baDoc?.memberSince || fallbackMemberSince,
          lastSignedIn: baDoc?.lastSignedIn || now.toISOString(),
          timeZone: baDoc?.timeZone || 'UTC',
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        });
      }

      return {
        id: String(existingLegacy?.id || baDoc?.legacyId || params.userId),
        name: cleanName,
        email: cleanEmail,
        photoURL: cleanPhoto,
        accountType: (baDoc?.accountType || existingLegacy?.accountType || 'Standard Volunteer') as UserProfileDoc['accountType'],
        memberSince: String(baDoc?.memberSince || existingLegacy?.memberSince || fallbackMemberSince),
        lastSignedIn: String(baDoc?.lastSignedIn || existingLegacy?.lastSignedIn || now.toISOString()),
        timeZone: String(baDoc?.timeZone || existingLegacy?.timeZone || 'UTC'),
      };
    }

    const prev = this.memUsers.get(cleanEmail);
    const updated: UserProfileDoc = {
      id: prev?.id || params.userId,
      name: cleanName,
      email: cleanEmail,
      photoURL: cleanPhoto,
      accountType: prev?.accountType || 'Standard Volunteer',
      memberSince: prev?.memberSince || fallbackMemberSince,
      lastSignedIn: prev?.lastSignedIn || now.toISOString(),
      timeZone: prev?.timeZone || 'UTC',
    };
    this.memUsers.set(cleanEmail, updated);
    return updated;
  }
}

export const dbManager = new DatabaseManager();
