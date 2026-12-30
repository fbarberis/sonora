import path from 'node:path';
import fs from 'node:fs';
import { ARTWORK_DIR, getDb, getSetting } from '../db/index.js';

function getPreferredWikiLangs(): string[] {
  const ui = (getSetting('ui_language', 'es') || 'es').toLowerCase().slice(0, 2);
  return Array.from(new Set([ui, 'en', 'es'].filter(Boolean)));
}

function wikiAlbumSuffix(lang: string): string {
  if (lang === 'es' || lang === 'pt') return 'álbum';
  return 'album';
}
import type { CreditCategory } from '../library/scanner.js';
import { getOrFetchLyrics } from './lyricsService.js';

const USER_AGENT = 'SonoraMusicPlayer/1.1 (clean-room open-source)';
let lastMbCall = 0;

async function rateLimitedMbFetch(url: string): Promise<any | null> {
  const now = Date.now();
  const wait = Math.max(0, 1150 - (now - lastMbCall));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastMbCall = Date.now();

  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function classifyMbRelation(type: string): CreditCategory {
  const t = (type || '').toLowerCase();
  if (
    t.includes('composer') ||
    t.includes('lyricist') ||
    t.includes('writer') ||
    t.includes('librettist') ||
    t.includes('arranger') ||
    t.includes('orchestrator') ||
    t.includes('translator')
  ) {
    return 'Composer';
  }
  if (t.includes('conductor') || t.includes('chorus master') || t.includes('bandleader') || t.includes('concertmaster')) {
    return 'Conductor';
  }
  if (
    t.includes('orchestra') ||
    t.includes('choir') ||
    t.includes('ensemble') ||
    t.includes('quartet') ||
    t.includes('band') ||
    t.includes('performing orchestra')
  ) {
    return 'Ensemble';
  }
  if (
    t.includes('producer') ||
    t.includes('executive producer') ||
    t.includes('engineer') ||
    t.includes('recording') ||
    t.includes('mix') ||
    t.includes('master') ||
    t.includes('editing') ||
    t.includes('programming') ||
    t.includes('sound') ||
    t.includes('artwork') ||
    t.includes('design') ||
    t.includes('photo') ||
    t.includes('liner notes') ||
    t.includes('studio')
  ) {
    return 'Production';
  }
  return 'Performer';
}

function capFirst(s: string): string {
  const trimmed = (s || '').trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function formatMbRole(rel: any): string {
  const rawType = String(rel?.type || '').trim();
  const t = rawType.toLowerCase();
  const attrs: string[] = Array.isArray(rel?.attributes)
    ? rel.attributes.map((a: any) => String(a || '').trim()).filter(Boolean)
    : [];

  if (attrs.length > 0) {
    if (t === 'instrument' || t === 'vocal' || t === 'performer') {
      return capFirst(attrs.join(', '));
    }
    return `${capFirst(rawType)}: ${attrs.join(', ')}`;
  }

  switch (t) {
    case 'instrument':
      return 'Instrumentalist';
    case 'vocal':
      return 'Vocals';
    case 'recording':
      return 'Recording Engineer';
    case 'mix':
      return 'Mixing Engineer';
    case 'mastering':
      return 'Mastering Engineer';
    case 'composer':
      return 'Composer';
    case 'lyricist':
      return 'Lyricist';
    case 'writer':
      return 'Author / Writer';
    case 'producer':
      return 'Producer';
    case 'recorded at':
      return 'Recording Studio';
    case 'mixed at':
      return 'Mixing Studio';
    case 'mastered at':
      return 'Mastering Studio';
    default:
      return rawType ? capFirst(rawType) : 'Contributor';
  }
}

function normalizeTrackTitle(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/g, ' ')
    .trim();
}

export function cleanAlbumTitleForSearch(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return s;

  const noisePattern =
    /\b(PBTHAL|MFSL|HDTracks|Hi-?Res|FLAC|DSD\d*|SACD|24[-/]\d+|16[-/]\d+|24\s*bit|96\s*kHz|192\s*kHz|Vinyl|WEB|CD\d*|Disc\s*\d+|LP|MQA|Deluxe(\s+Edition)?|Super\s+Deluxe|Expanded(\s+Edition)?|Remaster(ed)?(\s+\d{4})?|\d{4}\s+Remaster|Anniversary(\s+Edition)?|Special\s+Edition|Bonus\s+Tracks?|Mono|Stereo)\b/gi;

  // Strip bracketed/parenthesized segments that consist solely of noise/ripping/edition metadata
  s = s.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, (match) => {
    const inner = match.slice(1, -1).replace(noisePattern, '').replace(/[\s,._+\-/|:;]+/g, '');
    return inner.length === 0 ? '' : match;
  });

  // Also strip trailing bare noise tokens
  s = s.replace(noisePattern, (tok, _g, offset) => (offset > 2 ? ' ' : tok));

  // Remove empty brackets/parens and collapse whitespace/trailing dashes
  s = s
    .replace(/[\(\[]\s*[\)\]]/g, '')
    .replace(/\s*[-–—]+\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return s || String(raw || '').trim();
}

export function isSpamCreditName(name: string): boolean {
  const s = String(name || '').trim().toLowerCase();
  if (!s) return true;
  if (
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    s.includes('www.') ||
    s.includes('t.me/') ||
    s.includes('.com') ||
    s.includes('.net') ||
    s.includes('.org') ||
    s.includes('.ru') ||
    s.includes('pmedia') ||
    s.includes('@')
  ) {
    return true;
  }
  return false;
}

export function cleanSpamCredits(): { deleted: number } {
  const db = getDb();
  const info = db
    .prepare(
      `DELETE FROM credits
       WHERE LOWER(person_name) LIKE 'http%'
          OR LOWER(person_name) LIKE 'www.%'
          OR LOWER(person_name) LIKE '%t.me/%'
          OR LOWER(person_name) LIKE '%.com%'
          OR LOWER(person_name) LIKE '%.ru%'
          OR LOWER(person_name) LIKE '%pmedia%'`
    )
    .run();
  return { deleted: Number(info.changes || 0) };
}

function pickBestMbRelease(releases: any[], targetTrackCount = 0): any | null {
  if (!Array.isArray(releases) || releases.length === 0) return null;
  let best = releases[0];
  let bestScore = -9999;

  for (const rel of releases) {
    let score = 0;
    if (String(rel?.status || '').toLowerCase() === 'official') score += 40;
    if (String(rel?.['release-group']?.['primary-type'] || '').toLowerCase() === 'album') score += 25;
    if (Array.isArray(rel?.['label-info']) && rel['label-info'].length > 0) score += 15;
    if (rel?.country) score += 5;
    if (targetTrackCount > 0) {
      const mbCount = Number(rel?.['track-count'] || 0);
      if (mbCount === targetTrackCount) score += 30;
      else if (mbCount > 0) score -= Math.min(25, Math.abs(mbCount - targetTrackCount) * 2);
    }
    if (score > bestScore) {
      bestScore = score;
      best = rel;
    }
  }
  return best;
}

async function fetchDeezerArtistImage(artistName: string, artistId: number): Promise<string | null> {
  try {
    const res = await fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=3`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const items = Array.isArray(data?.data) ? data.data : [];
    const targetLower = artistName.trim().toLowerCase();
    const hit = items.find((it: any) => String(it.name || '').trim().toLowerCase() === targetLower) || items[0];
    const imgUrl = hit?.picture_xl || hit?.picture_big || hit?.picture_medium;
    if (!imgUrl || imgUrl.includes('default')) return null;

    const imgRes = await fetch(imgUrl, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 2000) return null;

    fs.mkdirSync(ARTWORK_DIR, { recursive: true });
    const outPath = path.join(ARTWORK_DIR, `artist_${artistId}.jpg`);
    fs.writeFileSync(outPath, buf);
    return `/artwork/artist_${artistId}.jpg`;
  } catch {
    return null;
  }
}

function parseI18nMap(raw: any): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === 'object' ? { ...parsed } : {};
  } catch {
    return {};
  }
}

export async function enrichArtist(artistId: number): Promise<any | null> {
  const db = getDb();
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId) as any;
  if (!artist) return null;
  if (!artist.name || artist.name === 'Unknown Artist') return artist;

  let currentImagePath: string | null = artist.image_path || null;
  const bioMap = parseI18nMap(artist.bio_i18n_json);

  // 1. Wikipedia (preferred UI language first, preserving all downloaded languages)
  const wikiLangs = getPreferredWikiLangs();
  const primaryLang = wikiLangs[0];
  let hasPrimaryBio =
    (primaryLang === 'es' && Boolean(artist.bio_es)) ||
    (primaryLang === 'en' && Boolean(artist.bio_en)) ||
    Boolean(bioMap[primaryLang]);

  for (const lang of wikiLangs) {
    // Skip languages we already have stored (never overwrite an existing language)
    if (lang === 'es' && artist.bio_es) {
      if (lang === primaryLang) hasPrimaryBio = true;
      continue;
    }
    if (lang === 'en' && artist.bio_en) {
      if (lang === primaryLang) hasPrimaryBio = true;
      continue;
    }
    if (bioMap[lang]) {
      if (lang === primaryLang) hasPrimaryBio = true;
      continue;
    }
    if (hasPrimaryBio && lang !== 'es' && lang !== 'en') continue;
    try {
      const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        artist.name
      )}&srlimit=1&format=json`;
      const sRes = await fetch(searchUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      });
      if (!sRes.ok) continue;
      const sData = (await sRes.json()) as any;
      const title = sData?.query?.search?.[0]?.title;
      if (!title) continue;

      const sumUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      const sumRes = await fetch(sumUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      });
      if (!sumRes.ok) continue;
      const sum = (await sumRes.json()) as any;

      const wikiPage = sum?.content_urls?.desktop?.page || null;
      if (sum?.extract && sum.extract.length > 40) {
        bioMap[lang] = sum.extract;
        const bioJson = JSON.stringify(bioMap);
        if (lang === 'es') {
          db.prepare('UPDATE artists SET bio_es = ?, bio_i18n_json = ?, bio_source = COALESCE(bio_source, ?), wikipedia_url = COALESCE(wikipedia_url, ?) WHERE id = ?').run(
            sum.extract,
            bioJson,
            wikiPage || 'Wikipedia ES',
            wikiPage,
            artistId
          );
          artist.bio_es = sum.extract;
        } else if (lang === 'en') {
          db.prepare('UPDATE artists SET bio_en = ?, bio_i18n_json = ?, bio_source = COALESCE(bio_source, ?), wikipedia_url = COALESCE(wikipedia_url, ?) WHERE id = ?').run(
            sum.extract,
            bioJson,
            wikiPage || 'Wikipedia EN',
            wikiPage,
            artistId
          );
          artist.bio_en = sum.extract;
        } else {
          db.prepare('UPDATE artists SET bio_i18n_json = ?, bio_source = COALESCE(bio_source, ?), wikipedia_url = COALESCE(wikipedia_url, ?) WHERE id = ?').run(
            bioJson,
            wikiPage || `Wikipedia ${lang.toUpperCase()}`,
            wikiPage,
            artistId
          );
        }
        if (lang === primaryLang) {
          hasPrimaryBio = true;
        }
      }

      if (!currentImagePath && sum?.thumbnail?.source) {
        try {
          const imgRes = await fetch(sum.thumbnail.source, {
            headers: { 'User-Agent': USER_AGENT },
            signal: AbortSignal.timeout(8000),
          });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (buf.length > 2000) {
              fs.mkdirSync(ARTWORK_DIR, { recursive: true });
              const outPath = path.join(ARTWORK_DIR, `artist_${artistId}.jpg`);
              fs.writeFileSync(outPath, buf);
              currentImagePath = `/artwork/artist_${artistId}.jpg`;
              db.prepare('UPDATE artists SET image_path = ? WHERE id = ?').run(currentImagePath, artistId);
            }
          }
        } catch {
          // ignore
        }
      }

      if (lang === 'es' && sum?.extract) break;
    } catch {
      // ignore
    }
  }

  // 2. Deezer high-res square portrait fallback when Wikipedia lacks image
  if (!currentImagePath) {
    const dzImg = await fetchDeezerArtistImage(artist.name, artistId);
    if (dzImg) {
      db.prepare('UPDATE artists SET image_path = ? WHERE id = ?').run(dzImg, artistId);
    }
  }

  // 3. MusicBrainz artist MBID + country + life-span + tags + relations
  let mbid: string | null = artist.mbid || null;
  if (!mbid) {
    const mb = await rateLimitedMbFetch(
      `https://musicbrainz.org/ws/2/artist/?query=artist:${encodeURIComponent(artist.name)}&limit=1&fmt=json`
    );
    const hit = mb?.artists?.[0];
    if (hit) {
      mbid = hit.id;
      const bornOrFormed = hit['life-span']?.begin || null;
      const tags = Array.isArray(hit.tags)
        ? hit.tags
            .sort((a: any, b: any) => (b.count || 0) - (a.count || 0))
            .slice(0, 8)
            .map((t: any) => t.name)
            .filter(Boolean)
        : [];
      db.prepare(
        `UPDATE artists SET
          mbid = ?,
          country = COALESCE(country, ?),
          born_or_formed = COALESCE(born_or_formed, ?),
          tags_json = CASE WHEN tags_json = '[]' THEN ? ELSE tags_json END
         WHERE id = ?`
      ).run(mbid, hit.country || null, bornOrFormed, JSON.stringify(tags), artistId);
    }
  }

  if (mbid) {
    const detail = await rateLimitedMbFetch(
      `https://musicbrainz.org/ws/2/artist/${mbid}?inc=artist-rels+tags&fmt=json`
    );
    if (detail) {
      if (Array.isArray(detail.tags) && detail.tags.length > 0) {
        const tags = detail.tags
          .sort((a: any, b: any) => (b.count || 0) - (a.count || 0))
          .slice(0, 10)
          .map((t: any) => t.name)
          .filter(Boolean);
        db.prepare('UPDATE artists SET tags_json = ? WHERE id = ?').run(JSON.stringify(tags), artistId);
      }
      if (Array.isArray(detail.relations)) {
        const insertRel = db.prepare(
          `INSERT OR IGNORE INTO artist_relations (artist_id, related_name, related_artist_id, relation_type, weight)
           VALUES (?, ?, ?, ?, ?)`
        );
        const findLocalArtist = db.prepare('SELECT id FROM artists WHERE LOWER(name) = LOWER(?) LIMIT 1');
        for (const r of detail.relations.slice(0, 40)) {
          const relName = r?.artist?.name;
          if (!relName || relName.toLowerCase() === artist.name.toLowerCase()) continue;
          const localMatch = findLocalArtist.get(relName) as { id: number } | undefined;
          let relType = r.type || 'collaborator';
          if (relType === 'member of band') {
            relType = r.direction === 'backward' ? 'member' : 'member_of';
          }
          insertRel.run(artistId, relName, localMatch?.id || null, relType, localMatch ? 2.0 : 1.0);
        }
      }
    }
  }

  db.prepare("UPDATE artists SET enriched_at = datetime('now') WHERE id = ?").run(artistId);
  return db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
}

export async function enrichAlbum(albumId: number, force = false): Promise<any | null> {
  const db = getDb();
  const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId) as any;
  if (!album) return null;

  // 1. MusicBrainz release lookup for credits, label, studio, works, tags & cover art
  const cleanTitle = cleanAlbumTitleForSearch(album.title);
  const mbCreditsCount = (
    db.prepare("SELECT COUNT(*) as c FROM credits WHERE album_id = ? AND source = 'musicbrainz'").get(albumId) as any
  ).c as number;

  let mbid: string | null = album.mbid || null;
  if (!mbid || (force && mbCreditsCount <= 3)) {
    const artist = String(album.album_artist || '').trim();
    const quotedQuery = `release:"${cleanTitle}"+AND+artist:"${artist}"`;
    let mb = await rateLimitedMbFetch(
      `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(quotedQuery)}&limit=8&fmt=json`
    );
    let releases: any[] = Array.isArray(mb?.releases) ? mb.releases : [];

    if (releases.length === 0) {
      const looseQuery = `release:${encodeURIComponent(cleanTitle)}+AND+artist:${encodeURIComponent(artist)}`;
      mb = await rateLimitedMbFetch(`https://musicbrainz.org/ws/2/release/?query=${looseQuery}&limit=8&fmt=json`);
      releases = Array.isArray(mb?.releases) ? mb.releases : [];
    }

    if (releases.length === 0) {
      const rgQuery = `releasegroup:"${cleanTitle}"+AND+artist:"${artist}"`;
      const rgRes = await rateLimitedMbFetch(
        `https://musicbrainz.org/ws/2/release-group/?query=${encodeURIComponent(rgQuery)}&limit=3&fmt=json`
      );
      const rgId = rgRes?.['release-groups']?.[0]?.id;
      if (rgId) {
        const rgReleases = await rateLimitedMbFetch(
          `https://musicbrainz.org/ws/2/release/?release-group=${rgId}&limit=5&fmt=json`
        );
        releases = Array.isArray(rgReleases?.releases) ? rgReleases.releases : [];
      }
    }

    const rel = pickBestMbRelease(releases, Number(album.track_count || 0));
    if (rel?.id) {
      mbid = rel.id;
      const label = rel['label-info']?.[0]?.label?.name || null;
      const catNum = rel['label-info']?.[0]?.['catalog-number'] || null;
      const year = rel.date ? parseInt(rel.date.slice(0, 4), 10) : null;
      const releaseType = rel['release-group']?.['primary-type'] || null;
      const country = rel.country || null;
      db.prepare(
        `UPDATE albums SET
          mbid = ?,
          label = COALESCE(label, ?),
          catalog_number = COALESCE(catalog_number, ?),
          year = COALESCE(year, ?),
          release_type = COALESCE(release_type, ?),
          country = COALESCE(country, ?)
         WHERE id = ?`
      ).run(mbid, label, catNum, year && year > 1900 ? year : null, releaseType, country, albumId);
    }
  }

  if (mbid) {
    let detail = await rateLimitedMbFetch(
      `https://musicbrainz.org/ws/2/release/${mbid}?inc=recordings+artist-rels+recording-level-rels+work-rels+work-level-rels+place-rels+labels+release-groups+tags&fmt=json`
    );
    if (!detail) {
      detail = await rateLimitedMbFetch(
        `https://musicbrainz.org/ws/2/release/${mbid}?inc=recordings+artist-rels+recording-level-rels+labels+release-groups+tags&fmt=json`
      );
    }

    if (detail) {
      const labelInfo = detail['label-info']?.[0];
      const label = labelInfo?.label?.name || null;
      const catNum = labelInfo?.['catalog-number'] || null;
      const country = detail.country || null;
      const releaseType = detail['release-group']?.['primary-type'] || null;

      // Aggregate top tags / moods from release & release-group
      const rawTags: Array<{ name: string; count: number }> = [];
      if (Array.isArray(detail.tags)) rawTags.push(...detail.tags);
      if (Array.isArray(detail['release-group']?.tags)) rawTags.push(...detail['release-group'].tags);
      const tagMap = new Map<string, number>();
      for (const t of rawTags) {
        const name = String(t?.name || '').trim().toLowerCase();
        if (!name) continue;
        tagMap.set(name, (tagMap.get(name) || 0) + (Number(t?.count) || 1));
      }
      const moods = Array.from(tagMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([n]) => capFirst(n));

      let recordingStudio: string | null = null;
      if (Array.isArray(detail.relations)) {
        for (const r of detail.relations) {
          const rt = String(r?.type || '').toLowerCase();
          if (r?.place?.name && (rt.includes('recorded at') || rt.includes('mixed at'))) {
            recordingStudio = r.place.name;
            if (rt.includes('recorded at')) break;
          }
        }
      }

      db.prepare(
        `UPDATE albums SET
          label = COALESCE(label, ?),
          catalog_number = COALESCE(catalog_number, ?),
          country = COALESCE(country, ?),
          release_type = COALESCE(release_type, ?),
          recording_studio = COALESCE(recording_studio, ?),
          moods_json = CASE WHEN ? != '[]' THEN ? ELSE moods_json END
         WHERE id = ?`
      ).run(
        label,
        catNum,
        country,
        releaseType,
        recordingStudio,
        JSON.stringify(moods),
        JSON.stringify(moods),
        albumId
      );

      const insertCredit = db.prepare(
        `INSERT OR IGNORE INTO credits (album_id, track_id, person_name, role_name, role_category, source)
         VALUES (?, ?, ?, ?, ?, 'musicbrainz')`
      );

      // Album-level relations (artists + places/studios)
      if (Array.isArray(detail.relations)) {
        for (const r of detail.relations) {
          if (r?.artist?.name && !isSpamCreditName(r.artist.name)) {
            insertCredit.run(albumId, null, r.artist.name, formatMbRole(r), classifyMbRelation(r.type));
          } else if (r?.place?.name && !isSpamCreditName(r.place.name)) {
            insertCredit.run(albumId, null, r.place.name, formatMbRole(r), 'Production');
          }
        }
      }

      // Track-level & work-level credits from media[].tracks[]
      if (Array.isArray(detail.media)) {
        const localTracks = db
          .prepare('SELECT id, disc_number, track_number, title FROM tracks WHERE album_id = ?')
          .all(albumId) as Array<{ id: number; disc_number: number; track_number: number; title: string }>;

        const byDiscTrack = new Map<string, number>();
        const byNormTitle = new Map<string, number>();
        for (const lt of localTracks) {
          if (lt.track_number > 0) {
            byDiscTrack.set(`${lt.disc_number || 1}:${lt.track_number}`, lt.id);
          }
          const nt = normalizeTrackTitle(lt.title);
          if (nt) byNormTitle.set(nt, lt.id);
        }

        const updateTrackWork = db.prepare(
          'UPDATE tracks SET work_title = COALESCE(work_title, ?), work_mbid = COALESCE(work_mbid, ?) WHERE id = ?'
        );

        for (const medium of detail.media) {
          const discNo = Number(medium?.position) || 1;
          if (!Array.isArray(medium?.tracks)) continue;
          for (const mbTrack of medium.tracks) {
            const trackNo = Number(mbTrack?.position) || 0;
            const rec = mbTrack?.recording;
            if (!rec) continue;

            const matchedId =
              byDiscTrack.get(`${discNo}:${trackNo}`) ??
              byNormTitle.get(normalizeTrackTitle(mbTrack?.title || rec?.title || '')) ??
              null;

            if (!Array.isArray(rec.relations)) continue;
            for (const r of rec.relations) {
              if (r?.artist?.name && !isSpamCreditName(r.artist.name)) {
                insertCredit.run(albumId, matchedId, r.artist.name, formatMbRole(r), classifyMbRelation(r.type));
              } else if (r?.place?.name && !isSpamCreditName(r.place.name)) {
                insertCredit.run(albumId, matchedId, r.place.name, formatMbRole(r), 'Production');
                if (!recordingStudio && String(r?.type || '').toLowerCase().includes('recorded at')) {
                  recordingStudio = r.place.name;
                  db.prepare('UPDATE albums SET recording_studio = COALESCE(recording_studio, ?) WHERE id = ?').run(
                    recordingStudio,
                    albumId
                  );
                }
              } else if (r?.work) {
                const work = r.work;
                if (matchedId && work.title) {
                  updateTrackWork.run(work.title, work.id || null, matchedId);
                }
                if (Array.isArray(work.relations)) {
                  for (const wr of work.relations) {
                    if (wr?.artist?.name && !isSpamCreditName(wr.artist.name)) {
                      insertCredit.run(albumId, matchedId, wr.artist.name, formatMbRole(wr), 'Composer');
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // Cover Art Archive fallback if album lacks local cover
    if (!album.cover_path) {
      try {
        const caRes = await fetch(`https://coverartarchive.org/release/${mbid}/front-500`, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (caRes.ok) {
          const buf = Buffer.from(await caRes.arrayBuffer());
          fs.mkdirSync(ARTWORK_DIR, { recursive: true });
          const outPath = path.join(ARTWORK_DIR, `album_${albumId}.jpg`);
          fs.writeFileSync(outPath, buf);
          db.prepare('UPDATE albums SET cover_path = ? WHERE id = ?').run(`/artwork/album_${albumId}.jpg`, albumId);
        }
      } catch {
        // ignore
      }
    }
  }

  // 2. Wikipedia album summary (preserve ALL downloaded languages; only fetch missing languages)
  const wikiLangs = getPreferredWikiLangs();
  const primaryLang = wikiLangs[0];
  const reviewMap = parseI18nMap(album.review_i18n_json);
  const hasLangReview = (l: string) =>
    (l === 'es' && Boolean(album.review_es)) ||
    (l === 'en' && Boolean(album.review_en)) ||
    Boolean(reviewMap[l]);

  if (!hasLangReview(primaryLang)) {
    for (const lang of wikiLangs) {
      if (hasLangReview(lang)) continue;
      try {
        const suffix = wikiAlbumSuffix(lang);
        const q = `${cleanTitle} ${album.album_artist || ''} ${suffix}`;
        const sRes = await fetch(
          `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&format=json`,
          { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8000) }
        );
        if (!sRes.ok) continue;
        const sData = (await sRes.json()) as any;
        const title = sData?.query?.search?.[0]?.title;
        if (!title) continue;
        const needle = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
        const hay = title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (needle.length >= 3 && !hay.includes(needle)) continue;

        const sumRes = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(8000),
        });
        if (!sumRes.ok) continue;
        const sum = (await sumRes.json()) as any;
        if (sum?.extract && sum.extract.length > 60) {
          const src = sum.content_urls?.desktop?.page || `Wikipedia ${lang.toUpperCase()}`;
          reviewMap[lang] = sum.extract;
          const reviewJson = JSON.stringify(reviewMap);
          if (lang === 'en') {
            db.prepare('UPDATE albums SET review_en = ?, review_i18n_json = ?, review_source = COALESCE(review_source, ?) WHERE id = ?').run(
              sum.extract,
              reviewJson,
              src,
              albumId
            );
            album.review_en = sum.extract;
          } else if (lang === 'es') {
            db.prepare('UPDATE albums SET review_es = ?, review_i18n_json = ?, review_source = COALESCE(review_source, ?) WHERE id = ?').run(
              sum.extract,
              reviewJson,
              src,
              albumId
            );
            album.review_es = sum.extract;
          } else {
            db.prepare('UPDATE albums SET review_i18n_json = ?, review_source = COALESCE(review_source, ?) WHERE id = ?').run(
              reviewJson,
              src,
              albumId
            );
          }
          if (lang === primaryLang) break;
        }
      } catch {
        // ignore
      }
    }
  }

  db.prepare("UPDATE albums SET enriched_at = datetime('now') WHERE id = ?").run(albumId);
  return db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId);
}

export async function fetchTrackLyrics(trackId: number, forceRefresh = false): Promise<{ synced: string | null; plain: string | null; source?: string | null }> {
  return getOrFetchLyrics(trackId, forceRefresh);
}
