export interface ExportableTrack {
  title?: string | null;
  artist_name?: string | null;
  album_title?: string | null;
  duration_sec?: number | null;
  file_path?: string | null;
  codec?: string | null;
  sample_rate?: number | null;
  bit_depth?: number | null;
  dynamic_range?: number | null;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatPlaylistM3u8(tracks: ExportableTrack[], playlistName?: string): string {
  const lines: string[] = ['#EXTM3U'];
  if (playlistName) {
    lines.push(`#PLAYLIST:${playlistName.replace(/[\r\n]+/g, ' ')}`);
  }
  for (const t of tracks) {
    const dur = Number.isFinite(Number(t.duration_sec)) ? Math.round(Number(t.duration_sec)) : -1;
    const artist = String(t.artist_name || '').trim();
    const title = String(t.title || 'Unknown').trim();
    const display = artist ? `${artist} - ${title}` : title;
    lines.push(`#EXTINF:${dur},${display}`);
    lines.push(String(t.file_path || ''));
  }
  return lines.join('\n') + '\n';
}

export function formatPlaylistCsv(tracks: ExportableTrack[]): string {
  const header = [
    'title',
    'artist',
    'album',
    'duration_sec',
    'codec',
    'sample_rate',
    'bit_depth',
    'dynamic_range',
    'file_path',
  ].join(',');
  const rows = tracks.map((t) =>
    [
      escapeCsvCell(t.title),
      escapeCsvCell(t.artist_name),
      escapeCsvCell(t.album_title),
      escapeCsvCell(t.duration_sec ?? ''),
      escapeCsvCell(t.codec),
      escapeCsvCell(t.sample_rate ?? ''),
      escapeCsvCell(t.bit_depth ?? ''),
      escapeCsvCell(t.dynamic_range ?? ''),
      escapeCsvCell(t.file_path),
    ].join(',')
  );
  return [header, ...rows].join('\n') + '\n';
}
