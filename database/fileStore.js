// Local JSON file storage engine.
// Drop-in replacement for the small subset of the MongoDB driver API used
// by database/db.js (insertOne, updateOne, updateMany, deleteOne,
// deleteMany, findOne, find().toArray(), createIndex). No external
// database or network connection required — everything is persisted to
// a single JSON file on disk.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'storage.json');

let store = {};
let loaded = false;
let dirty = false;
let saveTimer = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function load() {
  if (loaded) return;
  ensureDir();
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      store = raw ? JSON.parse(raw) : {};
    }
  } catch (err) {
    console.error('[Storage] Failed to read storage.json, starting with an empty database:', err.message);
    store = {};
  }
  loaded = true;
}

function flush() {
  ensureDir();
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(store));
  } catch (err) {
    console.error('[Storage] Failed to save storage.json:', err.message);
  }
}

function flushIfDirty() {
  if (!dirty) return;
  dirty = false;
  flush();
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushIfDirty();
  }, 1000);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

function getArray(name) {
  load();
  if (!Array.isArray(store[name])) store[name] = [];
  return store[name];
}

function matchesValue(actual, expected) {
  if (expected && typeof expected === 'object' && !(expected instanceof Date) && !Array.isArray(expected)) {
    if (expected.$regex !== undefined) {
      const re = expected.$regex instanceof RegExp
        ? expected.$regex
        : new RegExp(expected.$regex, expected.$options || '');
      return typeof actual === 'string' && re.test(actual);
    }
    if (expected.$in !== undefined) return expected.$in.includes(actual);
    if (expected.$ne !== undefined) return actual !== expected.$ne;
    return false;
  }
  return actual === expected;
}

function matches(doc, filter = {}) {
  return Object.entries(filter).every(([key, val]) => matchesValue(doc[key], val));
}

function applyUpdate(doc, update) {
  if (update.$set) Object.assign(doc, update.$set);
  if (update.$unset) for (const k of Object.keys(update.$unset)) delete doc[k];
  if (update.$inc) for (const [k, v] of Object.entries(update.$inc)) doc[k] = (doc[k] || 0) + v;
  return doc;
}

function collection(name) {
  return {
    async insertOne(doc) {
      const arr = getArray(name);
      const newDoc = { ...doc };
      arr.push(newDoc);
      scheduleSave();
      return { acknowledged: true, insertedId: newDoc._id };
    },
    async updateOne(filter, update, options = {}) {
      const arr = getArray(name);
      const idx = arr.findIndex(d => matches(d, filter));
      if (idx !== -1) {
        applyUpdate(arr[idx], update);
        scheduleSave();
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
      }
      if (options.upsert) {
        const newDoc = {};
        for (const [k, v] of Object.entries(filter)) {
          if (v === null || typeof v !== 'object') newDoc[k] = v;
        }
        applyUpdate(newDoc, update);
        arr.push(newDoc);
        scheduleSave();
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
      }
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
    },
    async updateMany(filter, update, options = {}) {
      const arr = getArray(name);
      let count = 0;
      for (const doc of arr) {
        if (matches(doc, filter)) {
          applyUpdate(doc, update);
          count++;
        }
      }
      if (count === 0 && options.upsert) {
        const newDoc = {};
        for (const [k, v] of Object.entries(filter)) {
          if (v === null || typeof v !== 'object') newDoc[k] = v;
        }
        applyUpdate(newDoc, update);
        arr.push(newDoc);
        count = 1;
      }
      if (count) scheduleSave();
      return { matchedCount: count, modifiedCount: count };
    },
    async deleteOne(filter) {
      const arr = getArray(name);
      const idx = arr.findIndex(d => matches(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      arr.splice(idx, 1);
      scheduleSave();
      return { deletedCount: 1 };
    },
    async deleteMany(filter = {}) {
      const arr = getArray(name);
      const before = arr.length;
      store[name] = arr.filter(d => !matches(d, filter));
      const deletedCount = before - store[name].length;
      if (deletedCount) scheduleSave();
      return { deletedCount };
    },
    async findOne(filter = {}) {
      const arr = getArray(name);
      return arr.find(d => matches(d, filter)) || null;
    },
    find(filter = {}) {
      const arr = getArray(name);
      return { toArray: async () => arr.filter(d => matches(d, filter)) };
    },
    async createIndex() {
      return null;
    }
  };
}

function listCollectionNames() {
  load();
  return Object.keys(store);
}

// Make sure any pending changes are written to disk before the process exits.
process.on('exit', flushIfDirty);
process.on('SIGINT', () => { flushIfDirty(); process.exit(0); });
process.on('SIGTERM', () => { flushIfDirty(); process.exit(0); });

module.exports = { collection, listCollectionNames, load, flush: flushIfDirty };
