/** Note sur 5, lisible aussi sans la couleur. */
export default function Etoiles({ note, nombre }: { note: number; nombre?: number }) {
  return (
    <span className="etoiles">
      <span aria-hidden="true">{'★'.repeat(Math.round(note))}<span className="etoiles-vides">{'★'.repeat(5 - Math.round(note))}</span></span>
      <span>{note.toLocaleString('fr-FR')}<span className="sr-only"> sur 5</span>{nombre !== undefined && ` (${nombre} avis)`}</span>
    </span>
  );
}
