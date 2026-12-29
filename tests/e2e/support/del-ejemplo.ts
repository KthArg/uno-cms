/**
 * Los e2e escritos sobre el contenido de ejemplo: `hero`, `testimonials`, `faqs` (spec 23).
 *
 * Los e2e van contra la web que se despliega, así que no se les puede poner otro modelo. Una copia
 * que tenga el suyo los deja fuera en `playwright.config.ts`, y los que lleguen nuevos ya vienen en
 * la lista:
 *
 *     testIgnore: DEL_EJEMPLO,
 *
 * Si ha adaptado alguno, lo saca con un `filter`. **Quitarlos no es gratis**: son los que prueban
 * editar, publicar y ver la vista previa en un navegador. Una copia que los quita necesita al menos
 * un recorrido propio que haga eso con su modelo.
 */
export const DEL_EJEMPLO = [
  'aviso-al-publicar',
  'colecciones',
  'editor',
  'historial',
  'idiomas',
  'panel-en-un-movil',
  'panel-shell',
  'preview',
  'public-content',
  'publicacion',
  'recorrido',
  'vista-previa',
].map((nombre) => `**/${nombre}.spec.ts`);
