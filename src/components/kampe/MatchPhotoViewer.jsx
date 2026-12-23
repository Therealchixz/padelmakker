import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppModal } from '../AppModal';

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Et billede i stort. Man bladrer ved at trække i billedet, med pilene eller med tastaturets piletaster. */
export function MatchPhotoViewer({ photos, startIndex = 0, ownerLabel, canDelete, deleting = false, onDelete, onClose }) {
  const trackRef = useRef(null);
  const startRef = useRef(startIndex);
  const [index, setIndex] = useState(startIndex);
  const count = photos.length;
  // Slettes det sidste billede i rækken, vises det før.
  const shown = Math.min(index, count - 1);
  const photo = photos[shown];

  // Åbn på det billede, man trykkede på, uden at rulle hen til det.
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = startRef.current * track.clientWidth;
  }, []);

  const goTo = (next) => {
    const track = trackRef.current;
    if (!track || next < 0 || next >= count) return;
    track.scrollTo({ left: next * track.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' });
  };

  const goToRef = useRef(goTo);
  useEffect(() => { goToRef.current = goTo; });
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'ArrowLeft') goToRef.current(shown - 1);
      else if (event.key === 'ArrowRight') goToRef.current(shown + 1);
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown]);

  const onScroll = (event) => {
    const { scrollLeft, clientWidth } = event.currentTarget;
    if (clientWidth) setIndex(Math.round(scrollLeft / clientWidth));
  };

  return (
    <AppModal
      open
      onClose={onClose}
      closeOnEscape={!deleting}
      closeOnBackdrop={!deleting}
      title={count > 1 ? `${shown + 1} af ${count}` : 'Billede'}
      ariaLabel="Billeder fra kampen"
      maxWidth="640px"
      showClose
    >
      <div className="pm-vindue pm-fotovis">
        <div className="pm-fotovis-spor" ref={trackRef} onScroll={onScroll} data-no-swipe-back>
          {photos.map((p, i) => (
            <div key={p.id} aria-hidden={i !== shown}>
              <img
                src={p.url}
                alt={`Billede fra kampen. ${ownerLabel(p)}`}
                loading={Math.abs(i - shown) <= 1 ? 'eager' : 'lazy'}
                decoding="async"
                draggable={false}
              />
            </div>
          ))}
        </div>
        <div className="pm-fotovis-bund">
          {count > 1 ? (
            <button type="button" className="pm-fotovis-pil" onClick={() => goTo(shown - 1)} disabled={shown === 0} aria-label="Forrige billede">
              <ChevronLeft size={22} aria-hidden />
            </button>
          ) : null}
          <p aria-live="polite">{ownerLabel(photo)}</p>
          {count > 1 ? (
            <button type="button" className="pm-fotovis-pil" onClick={() => goTo(shown + 1)} disabled={shown === count - 1} aria-label="Næste billede">
              <ChevronRight size={22} aria-hidden />
            </button>
          ) : null}
        </div>
        {canDelete(photo) ? (
          <button type="button" className="pm-knap pm-knap--kant-roed pm-fotovis-slet" onClick={() => onDelete(photo)} disabled={deleting}>
            {deleting ? 'Sletter…' : 'Slet billede'}
          </button>
        ) : null}
      </div>
    </AppModal>
  );
}
