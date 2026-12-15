// Versionsnummern: normale Versionen "0.3.1", Vorabstände vom Zweig beta "0.3.1-beta.3".
// Ein Vorabstand liegt vor seiner Version (0.3.0 < 0.3.1-beta.1 < 0.3.1-beta.2 < 0.3.1).
// Bis 0.3.0 hieß der Zweig test ("0.3.0-test.21"); solche Stände liegen vor den beta-Ständen derselben Version.
export const VERSION_RE = /^\d+(\.\d+){1,3}(-[a-z]+\.\d+)?$/;

// Älteste Version, auf die man unter Einstellungen → System & Updates zurückspringen darf. Mit 0.3.0 wurde das
// öffentliche Repo neu aufgesetzt; ältere Stände gibt es dort nicht mehr (vorher galt „bis 0.2.52“).
export const MIN_INSTALLABLE = "0.3.0-beta.1";

// Version ohne Zusatz ("0.3.1-beta.3" → "0.3.1"), z. B. für den passenden Changelog-Eintrag
export const baseVersion = (v: string): string => v.replace(/-.*$/, "");

export function compareVersions(a: string, b: string): number {
  const [ba = "", pa] = a.split("-", 2);
  const [bb = "", pb] = b.split("-", 2);
  const na = ba.split(".").map((n) => Number(n) || 0);
  const nb = bb.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(na.length, nb.length); i++) if ((na[i] ?? 0) !== (nb[i] ?? 0)) return (na[i] ?? 0) - (nb[i] ?? 0);
  if (!pa && !pb) return 0;
  if (!pa) return 1; // fertige Version nach ihren Vorabständen
  if (!pb) return -1;
  const ra = preRank(pa);
  const rb = preRank(pb);
  if (ra !== rb) return ra - rb;
  return (Number(pa.split(".").pop()) || 0) - (Number(pb.split(".").pop()) || 0);
}

// Reihenfolge der Vorabstände derselben Version: alte test-Stände vor beta, beta vor rc
function preRank(pre: string): number {
  const name = pre.split(".")[0] ?? "";
  return name === "rc" ? 2 : name === "beta" ? 1 : 0;
}
