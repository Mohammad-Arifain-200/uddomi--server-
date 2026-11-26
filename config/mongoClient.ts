import { Db, MongoClient } from 'mongodb';

export interface MongoConnectionState {
  client: MongoClient | null;
  db: Db | null;
  connected: boolean;
  error: string | null;
}

const DB_NAME = process.env.MONGODB_DB_NAME?.trim() || 'goodgather';
const MONGO_RETRY_COOLDOWN_MS = 15_000;

const globalForMongo = globalThis as unknown as {
  __uddomiServerMongoClient?: MongoClient;
  __uddomiServerMongoDb?: Db;
  __uddomiServerMongoConnected?: boolean;
  __uddomiServerMongoError?: string | null;
  __uddomiServerMongoLastFailAt?: number;
  __uddomiServerMongoPromise?: Promise<MongoConnectionState>;
};

export function normalizeMongoUri(rawUri: string): { uri: string; diagnostic?: string } {
  let cleaned = rawUri.trim();
  if (/^MONGODB_URI\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/^MONGODB_URI\s*=\s*/i, '').trim();
  }
  cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();
  cleaned = cleaned.replace(/[\r\n]+/g, '').trim();

  const schemeMatch = cleaned.match(/^(mongodb(?:\+srv)?:\/\/)(.*)$/i);
  if (!schemeMatch) {
    return {
      uri: cleaned,
      diagnostic: 'MongoParseError: MONGODB_URI must start with mongodb:// or mongodb+srv://',
    };
  }

  const scheme = schemeMatch[1].toLowerCase();
  const rest = schemeMatch[2];

  if (/\s/.test(rest)) {
    return {
      uri: scheme + rest,
      diagnostic: 'MongoParseError: Connection string contains spaces or extra text',
    };
  }

  const atIdx = rest.lastIndexOf('@');
  if (atIdx === -1) {
    return {
      uri: scheme + rest,
      diagnostic: 'MongoParseError: Missing "@" between credentials and cluster host',
    };
  }

  const userInfo = rest.slice(0, atIdx);
  const hostAndRest = rest.slice(atIdx + 1);

  if (!hostAndRest || hostAndRest.startsWith('/')) {
    return {
      uri: scheme + rest,
      diagnostic: 'MongoParseError: Missing MongoDB cluster host after "@"',
    };
  }

  const colonIdx = userInfo.indexOf(':');
  if (colonIdx === -1) {
    return {
      uri: scheme + rest,
      diagnostic: 'MongoParseError: Missing ":" between database username and password',
    };
  }

  const rawUser = userInfo.slice(0, colonIdx);
  const rawPass = userInfo.slice(colonIdx + 1);

  if (!rawUser || !rawPass) {
    return {
      uri: scheme + rest,
      diagnostic: 'MongoParseError: Database username or password is empty',
    };
  }

  if (/^<(password|db_password)>$/i.test(rawPass)) {
    return {
      uri: scheme + rest,
      diagnostic:
        'MongoParseError: <password> placeholder in MONGODB_URI was not replaced with your actual DB password',
    };
  }

  const safeReencode = (val: string) => {
    try {
      return encodeURIComponent(decodeURIComponent(val));
    } catch {
      return encodeURIComponent(val);
    }
  };

  return {
    uri: `${scheme}${safeReencode(rawUser)}:${safeReencode(rawPass)}@${hostAndRest}`,
  };
}

export async function connectMongo(): Promise<MongoConnectionState> {
  if (
    globalForMongo.__uddomiServerMongoConnected &&
    globalForMongo.__uddomiServerMongoClient &&
    globalForMongo.__uddomiServerMongoDb
  ) {
    return {
      client: globalForMongo.__uddomiServerMongoClient,
      db: globalForMongo.__uddomiServerMongoDb,
      connected: true,
      error: null,
    };
  }

  if (
    globalForMongo.__uddomiServerMongoLastFailAt &&
    Date.now() - globalForMongo.__uddomiServerMongoLastFailAt < MONGO_RETRY_COOLDOWN_MS
  ) {
    return {
      client: null,
      db: null,
      connected: false,
      error: globalForMongo.__uddomiServerMongoError || 'MongoDB connection unavailable',
    };
  }

  if (globalForMongo.__uddomiServerMongoPromise) {
    return globalForMongo.__uddomiServerMongoPromise;
  }

  globalForMongo.__uddomiServerMongoPromise = (async (): Promise<MongoConnectionState> => {
    const rawUri = process.env.MONGODB_URI;
    if (!rawUri || !rawUri.trim()) {
      const errMsg = 'MONGODB_URI not set';
      globalForMongo.__uddomiServerMongoConnected = false;
      globalForMongo.__uddomiServerMongoError = errMsg;
      globalForMongo.__uddomiServerMongoLastFailAt = Date.now();
      return { client: null, db: null, connected: false, error: errMsg };
    }

    const { uri, diagnostic } = normalizeMongoUri(rawUri);
    if (diagnostic) {
      globalForMongo.__uddomiServerMongoConnected = false;
      globalForMongo.__uddomiServerMongoError = diagnostic;
      globalForMongo.__uddomiServerMongoLastFailAt = Date.now();
      return { client: null, db: null, connected: false, error: diagnostic };
    }

    try {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        maxPoolSize: 10,
      });
      await client.connect();
      const db = client.db(DB_NAME);

      globalForMongo.__uddomiServerMongoClient = client;
      globalForMongo.__uddomiServerMongoDb = db;
      globalForMongo.__uddomiServerMongoConnected = true;
      globalForMongo.__uddomiServerMongoError = null;
      globalForMongo.__uddomiServerMongoLastFailAt = undefined;

      return { client, db, connected: true, error: null };
    } catch (err: any) {
      const rawMsg = err?.message || String(err);
      const sanitizedMsg = rawMsg.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[redacted-uri]');
      const errMsg = `${err?.name || 'Error'}: ${sanitizedMsg}`;
      globalForMongo.__uddomiServerMongoConnected = false;
      globalForMongo.__uddomiServerMongoError = errMsg;
      globalForMongo.__uddomiServerMongoLastFailAt = Date.now();
      return { client: null, db: null, connected: false, error: errMsg };
    } finally {
      globalForMongo.__uddomiServerMongoPromise = undefined;
    }
  })();

  return globalForMongo.__uddomiServerMongoPromise;
}
