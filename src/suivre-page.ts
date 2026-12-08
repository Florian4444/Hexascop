// Pages communes statiques : bouton « Suivre » (Mes lieux, partagé avec la carte par le stockage local).
import { lieu, suivre, retirer, ROLES, MAX_LIEUX, surChangement, type Role } from './lieux';
import { evenement } from './mesure';

const bouton = document.getElementById('suivre-commune') as HTMLButtonElement | null;
const roles = document.getElementById('suivre-roles') as HTMLSelectElement | null;
const zone = document.getElementById('suivre-zone');
if (bouton && roles && zone) {
  const { code, nom } = bouton.dataset as { code: string; nom: string };
  roles.innerHTML = ROLES.map(([k, lib]) => `<option value="${k}">${lib}</option>`).join('');
  const maj = () => {
    const l = lieu(code);
    bouton.textContent = l ? '★ Suivie dans Mes lieux' : '☆ Suivre cette commune';
    bouton.setAttribute('aria-pressed', String(!!l));
    zone.hidden = !l;
    if (l) roles.value = l.role;
  };
  bouton.hidden = false;
  bouton.addEventListener('click', () => {
    if (lieu(code)) { retirer(code); evenement('lieu/retire'); }
    else if (suivre(code, nom, 'coeur')) evenement('lieu/suivi-page');
    else alert(`Mes lieux est plein (${MAX_LIEUX} communes) : retirez-en une sur la carte avant d’en ajouter une autre.`);
    maj();
  });
  roles.addEventListener('change', () => { suivre(code, nom, roles.value as Role); evenement(`lieu/role-${roles.value}`); maj(); });
  surChangement(maj);
  maj();
}
