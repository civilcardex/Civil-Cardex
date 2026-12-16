import type { Tutorial } from './helpTutorials.ts';

/** Reproductor del tutorial de la sección (mapa TUTORIALES en helpTutorials.ts).
 *  Embebido YouTube-nocookie/Vimeo — frame-src ya los permite (index.html + vercel.json).
 *  Al cerrar el panel el componente se desmonta y el iframe desaparece: el vídeo se detiene. */
export function VideoTutorial({ t }: { t: Tutorial }) {
  // Saneo antes de interpolar en la URL del iframe: solo [A-Za-z0-9_-] de 6-20 caracteres.
  const idSeguro = (id?: string) => (id && /^[\w-]{6,20}$/.test(id) ? id : null);
  const yt = idSeguro(t.yt);
  const vimeo = idSeguro(t.vimeo);
  const src = yt
    ? `https://www.youtube-nocookie.com/embed/${yt}`
    : vimeo
      ? `https://player.vimeo.com/video/${vimeo}`
      : null;
  if (!src) return null;
  return (
    <div style={{ marginTop: 10, padding: '10px 14px 14px', borderTop: '1px solid var(--line)' }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: 0.5,
          textTransform: 'uppercase',
          color: 'var(--txt3)',
          fontFamily: 'Geist, monospace',
          marginBottom: 8,
        }}
      >
        Video tutorial{t.titulo ? ` · ${t.titulo}` : ''}
      </div>
      {/* title dinámico abajo satisface jsx-a11y/iframe-has-title */}
      <iframe
        src={src}
        title={t.titulo || 'Video tutorial de la sección'}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        style={{
          width: '100%',
          aspectRatio: '16 / 9',
          border: '1px solid var(--line)',
          borderRadius: 6,
          background: 'var(--bg2)',
          display: 'block',
        }}
      />
    </div>
  );
}
