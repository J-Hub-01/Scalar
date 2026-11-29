export const STORAGE_KEY = 'saymarks-table-v2';

export function saveSession(storage, session) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function loadSession(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session || !session.data || !Array.isArray(session.data.columns) || !Array.isArray(session.data.rows) || !Array.isArray(session.undo)) return null;
    return session;
  } catch {
    return null;
  }
}
