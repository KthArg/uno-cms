import { expect, test, type Page } from '@playwright/test';

/**
 * T-354-3 y T-354-4: **la letra del panel, mirada en el navegador** (spec 24, ADR-1800).
 *
 * Que los ficheros estén en el repositorio no dice que se usen. Un `unicode-range` mal copiado o un
 * rango de pesos de menos no rompe el build: el panel sale con la letra de reserva o con una negrita
 * inventada por el navegador, y se parece lo bastante como para no notarlo.
 */

/** Pinta el texto dentro del contenedor del panel y devuelve su ancho en cada peso. */
async function anchos(page: Page, texto: string): Promise<number[]> {
  return page.evaluate(async (contenido) => {
    const panel = document.querySelector('.luz-del-panel');
    if (panel === null) throw new Error('no está el contenedor del panel');

    const muestras = [400, 500, 600, 700].map((peso) => {
      const muestra = document.createElement('span');
      muestra.textContent = contenido;
      muestra.style.cssText = `position:absolute;white-space:nowrap;font-size:64px;font-weight:${peso}`;
      panel.append(muestra);
      return muestra;
    });

    // `load` pide lo que haga falta para ese texto y espera a que llegue; medir antes daría el
    // ancho de la reserva.
    //
    // **Solo la familia del panel, y no la pila entera.** La reserva es `local("Arial")`, y donde no
    // hay Arial —el runner de CI, cualquier Linux— `load` la da por fallida con un `NetworkError`,
    // aunque la nuestra haya llegado bien. Falló así en CI y pasaba en Windows.
    await document.fonts.load('64px "Schibsted Grotesk"', contenido);

    const medidas = muestras.map((muestra) => muestra.getBoundingClientRect().width);
    muestras.forEach((muestra) => muestra.remove());
    return medidas;
  }, texto);
}

test('T-354-3 y T-354-4: una familia, cuatro pesos de verdad, y todo desde nuestro dominio', async ({
  page,
  baseURL,
}) => {
  const fuentes: string[] = [];
  page.on('request', (peticion) => {
    if (peticion.resourceType() === 'font') fuentes.push(peticion.url());
  });

  await page.goto('/admin/login');
  const panel = page.locator('.luz-del-panel');
  await expect(panel).toHaveCSS('font-family', /^"?Schibsted Grotesk"?,/);

  // Cuatro anchos distintos y crecientes: con un solo peso declarado, 400 y 500 medirían igual.
  const basicos = await anchos(page, 'Publicar cambios');
  expect(new Set(basicos).size).toBe(4);
  expect(basicos).toEqual([...basicos].sort((a, b) => a - b));

  // T-354-4: hasta aquí, solo el juego básico.
  expect(new Set(fuentes).size).toBe(1);

  await anchos(page, 'Łőž');
  expect(new Set(fuentes).size).toBe(2);

  for (const url of fuentes) expect(url.startsWith(`${baseURL}/_next/static/media/`)).toBe(true);
});
