// Uploads live in the KV binding DB: "files" = {id: meta}, bytes in "chunk:<id>:<n>".
// Only the owner and an admin can list or download a file.
import { contentJson } from "../../_lib.js";
export const CHUNK = 20 * 1024 * 1024;        // one KV value is at most 25 MiB
export const MAX_FILE = 300 * 1024 * 1024;    // one file
export const QUOTA = 900 * 1024 * 1024;       // all files together
// ext -> [mime, magic]; "site:/config.json" may add more ({"ext": {x: [mime, magic]}}) and names the ones the main upload takes ({"main": [...]})
const BASE_EXT = { pdf: ["application/pdf", "pdf"], zip: ["application/zip", "zip"],
  jpg: ["image/jpeg", "jpeg"], jpeg: ["image/jpeg", "jpeg"], png: ["image/png", "png"], webp: ["image/webp", "webp"], heic: ["image/heic", "ftyp"], heif: ["image/heif", "ftyp"],
  tif: ["image/tiff", "tiff"], tiff: ["image/tiff", "tiff"], doc: ["application/msword", "ole"], xls: ["application/vnd.ms-excel", "ole"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "zip"], xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "zip"],
  dwg: ["application/acad", "dwg"], dxf: ["application/dxf", "any"], txt: ["text/plain", "any"], rtf: ["application/rtf", "rtf"] };
export async function fileConfig(env) {
  const c = (await contentJson(env, "/config.json")) || {};
  return { ext: { ...BASE_EXT, ...(c.ext || {}) }, main: c.main || ["pdf", "zip"] };
}
export const extOf = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || "";
export async function getFiles(env) { return (await env.DB.get("files", "json")) || {}; }
export async function putFiles(env, f) { await env.DB.put("files", JSON.stringify(f)); }
export const canSee = (who, f) => who.role === "admin" || f.owner === who.email;
export const pub = (f) => ({ id: f.id, name: f.name, size: f.size, created: f.created, owner: f.owner, state: f.state, q: f.q || null, qid: f.qid || null });

// the first bytes must fit the kind of file; programs are refused whatever their name
export function sniff(magic, bytes) {
  const b = new Uint8Array(bytes.slice(0, 1024));
  const s = new TextDecoder("latin1").decode(b);
  if (s.startsWith("MZ") || s.startsWith("\x7fELF") || s.startsWith("#!") || (b[0] === 0xcf && b[1] === 0xfa && b[2] === 0xed && b[3] === 0xfe)) return false;
  switch (magic) {
    case "pdf": return s.includes("%PDF-");
    case "zip": return s.startsWith("PK\x03\x04") || s.startsWith("PK\x05\x06");
    case "ole": return s.startsWith("\xd0\xcf\x11\xe0");
    case "xml": return /^(\xef\xbb\xbf)?\s*<[?A-Za-z]/.test(s);
    case "jpeg": return b[0] === 0xff && b[1] === 0xd8;
    case "png": return s.startsWith("\x89PNG");
    case "webp": return s.startsWith("RIFF") && s.slice(8, 12) === "WEBP";
    case "ftyp": return s.slice(4, 8) === "ftyp";
    case "tiff": return s.startsWith("II*\x00") || s.startsWith("MM\x00*");
    case "dwg": return s.startsWith("AC10");
    case "rtf": return s.startsWith("{\\rtf");
    default: return b.length > 0;
  }
}
export async function deleteFile(env, files, id) {
  const f = files[id]; if (!f) return;
  for (let n = 0; n < (f.chunks || 0); n++) await env.DB.delete(`chunk:${id}:${n}`);
  delete files[id];
}
// a questionnaire definition, from the private content
export async function questionnaire(env, request, id) {
  if (!/^[a-z0-9-]{1,40}$/.test(id || "")) return null;
  return contentJson(env, `/questionnaires/${id}.json`);
}
export const questionIds = (q) => new Map(q.sections.flatMap((s) => s.questions.map((x) => [x.id, x])));
