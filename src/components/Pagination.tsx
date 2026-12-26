export default function Pagination({ page, parPage, total, onChange }: {
  page: number; parPage: number; total: number; onChange: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / parPage));
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label="Pages de résultats">
      <button className="btn-secondaire" disabled={page <= 1} onClick={() => onChange(page - 1)}>Précédent</button>
      <span>Page {page} sur {pages}</span>
      <button className="btn-secondaire" disabled={page >= pages} onClick={() => onChange(page + 1)}>Suivant</button>
    </nav>
  );
}
