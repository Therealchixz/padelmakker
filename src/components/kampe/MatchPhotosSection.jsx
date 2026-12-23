import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import {
  MAX_PHOTOS_PER_PLAYER,
  deleteMatchPhoto,
  fetchMatchPhotos,
  uploadMatchPhoto,
} from '../../lib/matchPhotos';
import { IMAGE_TYPES } from '../../lib/imageFile';
import { useConfirm } from '../../lib/ConfirmDialogProvider';
import { mapUserFacingError } from '../../lib/userFacingErrors';
import { MatchPhotoViewer } from './MatchPhotoViewer';
import '../../styles/kampfotos.css';

const firstName = (prof) => String(prof?.full_name || prof?.name || '').trim().split(/\s+/)[0] || '';

/**
 * "Billeder" på en spillet 2v2-kamp. De, der var med, kan lægge billeder op og slette deres egne.
 * Opretteren og admin kan se dem, hvis der er nogen; admin kan også slette.
 */
export function MatchPhotosSection({ matchId, currentUserId, canUpload = false, isAdmin = false, profilesById = {} }) {
  const ask = useConfirm();
  const fileRef = useRef(null);
  const [photos, setPhotos] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState('');
  const [openIndex, setOpenIndex] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const relinkedRef = useRef(false);
  // Skifter man kamp, mens der hentes eller lægges op, må svaret ikke lande på den nye kamp.
  const currentRef = useRef(matchId);
  currentRef.current = matchId;

  const load = useCallback(async (options) => {
    try {
      const rows = await fetchMatchPhotos(matchId, options);
      if (currentRef.current !== matchId) return;
      setPhotos(rows);
      setLoadFailed(false);
    } catch (err) {
      console.warn('Kampbilleder kunne ikke hentes:', err?.message || err);
      if (currentRef.current === matchId) setLoadFailed(true);
    }
  }, [matchId]);

  useEffect(() => {
    setPhotos(null);
    setMessage('');
    setOpenIndex(null);
    relinkedRef.current = false;
    void load();
  }, [load]);

  const isMine = (photo) => String(photo.user_id) === String(currentUserId);
  const ownerLabel = (photo) => {
    if (isMine(photo)) return 'Lagt op af dig';
    const name = firstName(profilesById[String(photo.user_id)]);
    return name ? `Lagt op af ${name}` : 'Lagt op af en af spillerne';
  };

  // Har kampen stået åben i over en time, virker linket ikke længere. Så hentes der nye én gang.
  const onImageError = () => {
    if (relinkedRef.current) return;
    relinkedRef.current = true;
    void load({ fresh: true });
  };

  const list = photos || [];
  const room = Math.max(0, MAX_PHOTOS_PER_PLAYER - list.filter(isMine).length);

  const onFiles = async (event) => {
    const picked = Array.from(event.target.files || []);
    event.target.value = '';
    const files = picked.slice(0, room);
    if (!files.length) return;
    setMessage('');
    let failed = 0;
    let lastError = null;
    for (let i = 0; i < files.length; i += 1) {
      setProgress({ now: i + 1, total: files.length });
      try {
        const row = await uploadMatchPhoto(matchId, currentUserId, files[i]);
        if (currentRef.current === matchId && row) setPhotos((prev) => [row, ...(prev || [])]);
      } catch (err) {
        console.warn('Kampbillede kunne ikke lægges op:', err?.message || err);
        failed += 1;
        lastError = err;
      }
    }
    setProgress(null);
    if (currentRef.current !== matchId) return;
    if (failed) {
      const why = mapUserFacingError(lastError, 'Prøv igen.');
      setMessage(files.length === 1 ? why : `${failed} af ${files.length} billeder kom ikke med. ${why}`);
    } else if (picked.length > files.length) {
      setMessage(`Du kan lægge ${MAX_PHOTOS_PER_PLAYER} billeder op fra hver kamp, så kun de første ${files.length} kom med.`);
    }
  };

  const onDelete = async (photo) => {
    const ok = await ask({
      title: 'Slet billedet?',
      description: 'Det forsvinder for alle, der kan se kampens billeder. Det kan ikke fortrydes.',
      confirmLabel: 'Ja, slet',
      cancelLabel: 'Fortryd',
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    setMessage('');
    try {
      await deleteMatchPhoto(photo);
      setPhotos((prev) => (prev || []).filter((p) => p.id !== photo.id));
      if (list.length <= 1) setOpenIndex(null);
    } catch (err) {
      setOpenIndex(null);
      setMessage(mapUserFacingError(err, 'Billedet blev ikke slettet. Prøv igen.'));
    } finally {
      setDeleting(false);
    }
  };

  if (!canUpload && !list.length) return null;

  const busy = Boolean(progress);
  const loaded = photos !== null;

  return (
    <section className="pm-fotos">
      <div className="pm-kd-section-h"><h3>Billeder</h3></div>
      <div className="pm-fotos-kort">
        {list.length ? (
          <div className="pm-fotos-net">
            {list.map((photo, i) => (
              <button key={photo.id} type="button" onClick={() => setOpenIndex(i)} aria-label={`Se billede ${i + 1} af ${list.length} i stort`}>
                <img src={photo.url} alt="" loading="lazy" decoding="async" onError={onImageError} />
              </button>
            ))}
          </div>
        ) : null}

        {loadFailed && !loaded ? (
          <>
            <p className="pm-fotos-tekst" role="alert">Billederne kunne ikke hentes.</p>
            <button type="button" className="pm-knap pm-knap--kant" onClick={() => { void load(); }}>Prøv igen</button>
          </>
        ) : null}

        {loaded && canUpload ? (
          <>
            <p className="pm-fotos-tekst">
              {list.length ? '' : 'Tog I et billede? Læg det op her. '}
              Kun kampens spillere, opretteren og admin kan se billederne.
            </p>
            {room > 0 || busy ? (
              <button type="button" className="pm-knap pm-knap--kant" onClick={() => fileRef.current?.click()} disabled={busy}>
                <ImagePlus size={20} aria-hidden />
                <span aria-live="polite">
                  {busy ? (progress.total > 1 ? `Lægger ${progress.now} af ${progress.total} op…` : 'Lægger op…') : 'Tilføj billeder'}
                </span>
              </button>
            ) : (
              <p className="pm-fotos-tekst">Du har lagt {MAX_PHOTOS_PER_PLAYER} billeder op, og flere er der ikke plads til. Slet et for at lægge et nyt op.</p>
            )}
            <input ref={fileRef} type="file" accept={IMAGE_TYPES.join(',')} multiple onChange={onFiles} hidden aria-label="Vælg billeder" />
          </>
        ) : null}

        {message ? <p className="pm-vindue-error" role="alert">{message}</p> : null}
      </div>

      {openIndex != null && list.length ? (
        <MatchPhotoViewer
          photos={list}
          startIndex={Math.min(openIndex, list.length - 1)}
          ownerLabel={ownerLabel}
          canDelete={(photo) => isMine(photo) || isAdmin}
          deleting={deleting}
          onDelete={onDelete}
          onClose={() => setOpenIndex(null)}
        />
      ) : null}
    </section>
  );
}
