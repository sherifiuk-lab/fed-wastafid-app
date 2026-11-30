/** Same key and format as the current app, so a device keeps its id after the upgrade (HANDOFF §3.3). */
export const DEVICE_KEY = 'fw_device_id';
const VALID = /^[A-Za-z0-9-]{8,64}$/;

let memoryId: string | null = null;

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/** Stable random id for this device (localStorage; in-memory if storage is blocked). */
export function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved && VALID.test(saved)) return saved;
    const id = newId();
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    memoryId ??= `tmp-${newId()}`;
    return memoryId;
  }
}
