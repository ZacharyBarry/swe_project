import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { demoDirectory, demoSession, type DemoUser } from './demoAuth';
import { Avatar } from '../../components/Avatar';

async function preparePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG, or WebP image up to 5 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This image could not be opened. Choose another file.'); });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    const size = Math.min(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the image.');
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 192, 192);
    return canvas.toDataURL('image/webp', .86);
  } finally { bitmap.close(); }
}

export function ProfilePhoto({user, onClose, onChangeAvatar}: {user: DemoUser; onClose: () => void; onChangeAvatar?: (image?:string)=>Promise<void>}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const selection = useRef(0);
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    return () => { selection.current++; };
  }, []);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const attempt = ++selection.current;
    setBusy(true); setPhoto(undefined); setError('');
    try {
      const image = await preparePhoto(file);
      if (attempt === selection.current) setPhoto(image);
    } catch (problem) {
      if (attempt === selection.current) setError(problem instanceof Error ? problem.message : 'Could not open photo.');
    } finally {
      if (attempt === selection.current) setBusy(false);
    }
  }

  async function save(next?: string) {
    setBusy(true);
    try {
      if (onChangeAvatar) await onChangeAvatar(next);
      else {
        const account = demoSession.requireUser();
        if (account.id !== user.id) throw new Error('Account changed. Reopen your profile to try again.');
        demoDirectory.setAvatar(account, next);
      }
      dialog.current?.close();
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not save photo.'); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} onCancel={event=>{ if (busy) event.preventDefault(); }} onClose={onClose} aria-labelledby="profile-photo-heading">
    <h2 id="profile-photo-heading">Profile photo</h2>
    <div className="stack profile-photo-editor">
      <Avatar user={{...user, avatar: photo ?? user.avatar}} />
      <label>Choose a photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} /></label>
      <p className="muted">JPEG, PNG, or WebP up to 5 MB.</p>
      {busy && <p role="status">Preparing photo…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button className="primary" type="button" disabled={!photo || busy} onClick={() => save(photo)}>Save photo</button>
        {user.avatar && <button type="button" disabled={busy} onClick={() => save()}>Remove photo</button>}
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </div>
  </dialog>;
}
