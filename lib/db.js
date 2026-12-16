import { MongoClient } from 'mongodb';

// Uses the database named in the link, or "secret_santa" if the link names none,
// so this app never mixes with other data on the same cluster.
async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  const open = () => new MongoClient(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 }).connect();
  // On some Windows / office / VPN networks Node can't do the SRV lookup that mongodb+srv:// needs
  // ("querySrv ECONNREFUSED"). Retry once using public DNS servers.
  const client = await open().catch(async e => {
    if (e?.syscall !== 'querySrv') throw e;
    (await import('node:dns')).setServers(['8.8.8.8', '1.1.1.1']);
    return open();
  });
  const name = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/.exec(uri)?.[1];
  const db = client.db(name || 'pasted');
  await db.collection('people').createIndex({ key: 1 }, { unique: true });
  return { people: db.collection('people'), state: db.collection('state'), attempts: db.collection('attempts'),
    images: db.collection('images'), reports: db.collection('reports') };
}

export function db() {
  globalThis._santaDb ??= connect().catch(e => { globalThis._santaDb = null; throw e; });
  return globalThis._santaDb;
}

// stage: open (collecting wishes) -> drawn (shuffled, employees see a locked card) -> revealed (employees see who they buy for; final)
// manual: id of the person left out of an odd-sized shuffle, for HR to arrange by hand.
export async function getState() {
  const { state } = await db();
  return { stage: 'open', pairs: null, target: null, budget: null, manual: null, ...await state.findOne({ _id: 'main' }), _id: 'main' };
}
