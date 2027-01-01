import { useEffect, useState } from 'react';
import { lireBlob, urlMedia } from '../api/http';

/** Photo ou vidéo publique. L'API ne précise pas le type : si l'image ne s'affiche pas, on essaie la vidéo. */
export function MediaPublic({ url, alt }: { url: string; alt: string }) {
  const [video, setVideo] = useState(false);
  return video
    ? <video className="media" src={urlMedia(url)} controls preload="metadata" aria-label={alt} />
    : <img className="media" src={urlMedia(url)} alt={alt} loading="lazy" onError={() => setVideo(true)} />;
}

/** Fichier protégé : téléchargé avec la session, puis affiché. */
export function MediaPrive({ url, mime, alt }: { url: string; mime?: string; alt: string }) {
  const [fichier, setFichier] = useState<{ url: string; type: string } | null>(null);
  const [echec, setEchec] = useState(false);
  useEffect(() => {
    let actif = true;
    let local = '';
    lireBlob(url).then((b) => {
      if (!actif) return;
      local = URL.createObjectURL(b);
      setFichier({ url: local, type: b.type });
    }).catch(() => { if (actif) setEchec(true); });
    return () => { actif = false; if (local) URL.revokeObjectURL(local); };
  }, [url]);

  if (echec) return <p className="petit">Fichier indisponible.</p>;
  if (!fichier) return <p className="petit">Chargement…</p>;
  const type = mime ?? fichier.type;
  if (type.startsWith('image/')) return <img className="media" src={fichier.url} alt={alt} />;
  if (type.startsWith('video/')) return <video className="media" src={fichier.url} controls aria-label={alt} />;
  return <a className="btn-secondaire" href={fichier.url} download={`${alt}.pdf`}>Télécharger le PDF</a>;
}
