/** YouTube video id from the usual link shapes, or `null`. */
export function youtubeId(url: string): string | null {
  const match =
    /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)([\w-]{11})/.exec(url) ??
    /^https:\/\/youtu\.be\/([\w-]{11})/.exec(url);
  return match ? match[1] : null;
}

export type VideoSource =
  | { kind: "youtube"; embedUrl: string; posterUrl: string }
  | { kind: "file"; url: string }
  | { kind: "link"; url: string };

/** How a sermon video can be shown: privacy-friendly YouTube embed, a media file, or a plain link. */
export function videoSource(url: string): VideoSource {
  const id = youtubeId(url);
  if (id) {
    return {
      kind: "youtube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      posterUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
  }
  return /\.(mp4|webm|m4v)(\?|$)/i.test(url) ? { kind: "file", url } : { kind: "link", url };
}
