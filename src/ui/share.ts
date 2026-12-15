/**
 * Sends a lesson file with the phone's share menu, or saves it to the phone when sharing files
 * isn't possible. Android Chrome only shares some file types (images, audio, video, PDF…), so a
 * .inkcast file may well take the "save" path there: the teacher then attaches it in WhatsApp
 * as a document.
 */
export async function shareLesson(file: Blob, title: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const name = `${title.replace(/[\\/:*?"<>|\n\r]+/g, '-').trim().slice(0, 60) || 'lesson'}.inkcast`;
  // Generic type, not application/zip: Android adds ".zip" to files typed as zip
  // ("lesson.inkcast.zip"). It has no extension for octet-stream, so our name is kept.
  const f = new File([file], name, { type: 'application/octet-stream' });

  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })) {
    try {
      await navigator.share({ files: [f], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Any other failure: fall through and save the file instead.
    }
  }

  const url = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
