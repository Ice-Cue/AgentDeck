// Anhänge im Terminal: welche Archive neben Bildern angenommen werden.
// Längere Endungen zuerst, damit „x.tar.gz“ nicht als „gz“ erkannt wird.
export const ARCHIVE_EXTS = [
  "tar.gz",
  "tar.bz2",
  "tar.xz",
  "tar.zst",
  "tgz",
  "tbz2",
  "txz",
  "zip",
  "rar",
  "7z",
  "gz",
  "bz2",
  "xz",
  "zst",
  "tar",
  "zim",
] as const;
export type ArchiveExt = (typeof ARCHIVE_EXTS)[number];

export function archiveExt(name: string): ArchiveExt | null {
  const n = name.toLowerCase();
  return ARCHIVE_EXTS.find((e) => n.endsWith(`.${e}`)) ?? null;
}

export const IMAGE_ATTACHMENT_EXTS = ["png", "jpg", "jpeg", "gif", "webp"] as const;

export function isImageAttachmentName(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return (IMAGE_ATTACHMENT_EXTS as readonly string[]).includes(ext);
}

// PDF-Dokumente (Inhalt wird zusätzlich per „%PDF-“ geprüft)
export function isPdfName(name: string): boolean {
  return name.toLowerCase().endsWith(".pdf");
}

// für <input type="file" accept="…">
export const ATTACHMENT_ACCEPT = [
  "application/pdf",
  ".pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  ...ARCHIVE_EXTS.map((e) => `.${e}`),
].join(",");
