// Petits utilitaires d'interface.
export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const mobile = () => window.innerWidth < 720;
