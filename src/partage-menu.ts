// Menu « Partager » de la fiche et du comparateur (balisage seul : le dessin des images est dans partage.ts).
export const menuPartage = (statut: string) => `<details class="partage">
  <summary class="bouton">Partager…</summary>
  <div class="partage-choix">
    <button type="button" class="bouton petit" data-action="copier-lien">Copier le lien</button>
    <button type="button" class="bouton petit" data-action="image" data-format="portrait">Image portrait (1080 × 1350)</button>
    <button type="button" class="bouton petit" data-action="image" data-format="paysage">Image paysage (1200 × 630)</button>
    <span class="note" role="status" id="${statut}"></span>
  </div>
</details>`;
