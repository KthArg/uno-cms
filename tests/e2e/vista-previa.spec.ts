import { expect, test } from '@playwright/test';
import { consultarValor, ejecutarSql } from './support/db';
import { crearYEntrar } from './support/session';

/**
 * T-J-1, T-J-7 y T-J-8: la vista previa en vivo, con dos ventanas de verdad (SPEC §6.1).
 *
 * **Esto es lo que `SPEC.md` §0 llama la razón de ser del proyecto.** Todo lo demás —el panel,
 * las actions, el historial— existe en cualquier CMS; escribir y ver la web cambiar al lado, no.
 *
 * Y solo se puede comprobar aquí: hace falta un iframe real, dos contextos de ventana y un canal
 * de mensajes entre ellos. Un test de componentes puede simular el mensaje —y lo hace, para los
 * casos hostiles— pero no puede demostrar que las dos piezas se entienden.
 */

test.describe.configure({ mode: 'serial' });

const CLAVE = 'faqs.vista-previa-e2e';
const PUBLICADO = 'la pregunta publicada';

test.beforeAll(() => {
  ejecutarSql('delete from content_entries where key = $1', [CLAVE]);
  ejecutarSql(
    `insert into content_entries (key, type, draft, published, status)
     values ($1, 'faqs', $2::jsonb, $2::jsonb, 'published')`,
    [CLAVE, JSON.stringify({ question: PUBLICADO, answer: { type: 'doc', content: [] } })]
  );
});

test('T-J-1 y T-J-7: escribir cambia el iframe sin recargarlo', async ({ page }) => {
  await crearYEntrar(page, { email: 'vista-previa-e2e@ejemplo.com', role: 'admin' });

  await page.goto(`/admin/content/${CLAVE}`);

  const marco = page.frameLocator('iframe[title="Vista previa de tu web"]');

  // Lo primero es que el iframe cargue **la landing**, no una página de error: si el token
  // fuera inválido esto sería un 404 y no habría nada dentro.
  await expect(marco.getByText(PUBLICADO)).toBeVisible({ timeout: 15_000 });

  // Y ahora lo que importa. Se escribe en el formulario del panel...
  await page.getByLabel(/Pregunta/).fill('ESCRITO SIN GUARDAR');

  // ...y la vista previa lo enseña. Sin recargar el iframe, sin publicar y sin que haya llegado
  // a guardarse: el mensaje va del formulario al iframe por `postMessage`.
  await expect(marco.getByText('ESCRITO SIN GUARDAR')).toBeVisible({ timeout: 10_000 });
  await expect(marco.getByText(PUBLICADO)).toHaveCount(0);
});

test('T-J-8: la vista previa no persiste nada por su cuenta', async ({ page }) => {
  await crearYEntrar(page, { email: 'vista-previa-persiste@ejemplo.com', role: 'admin' });

  const antes = consultarValor('select published from content_entries where key = $1', [CLAVE]);

  await page.goto(`/admin/content/${CLAVE}`);

  // Se espera al `main` del iframe y no a un texto concreto: el borrador lo pudo cambiar el
  // test anterior, y depender de eso ataría este test al orden de ejecución del fichero.
  const marco = page.frameLocator('iframe[title="Vista previa de tu web"]');
  await expect(marco.locator('main')).toBeAttached({ timeout: 15_000 });

  // Lo publicado no se toca. Quien mira una vista previa no está publicando, y confundir las dos
  // cosas sería el peor fallo posible de esta pantalla: se escribe *para* ver antes de publicar.
  expect(consultarValor('select published from content_entries where key = $1', [CLAVE])).toBe(
    antes
  );
});

test('el iframe no se puede embeber desde fuera (§6.2)', async ({ page }) => {
  const respuesta = await page.goto('/preview?token=basura');

  // `frame-ancestors 'self'` es lo que impide que un tercero monte la vista previa dentro de su
  // propia página y lea por encima del hombro. Va en la CSP de todas las respuestas.
  const csp = respuesta?.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("frame-ancestors 'self'");
});

/**
 * T-R-15: **la vista previa de una web de este repositorio sigue igual** (spec 08 §6.4).
 *
 * Esta suite corre sin `PREVIEW_ORIGINS`, o sea en el estado por defecto de cualquier
 * despliegue. Los tests de arriba ya demuestran que la vista previa funciona; lo que este añade
 * es que **apunta a donde apuntaba**: si algún día el iframe empezara a salir hacia fuera sin
 * que nadie configurara nada, se vería aquí y no en producción.
 */
test('T-R-15: sin fase remota, el iframe apunta a `/preview` de este sitio', async ({ page }) => {
  await crearYEntrar(page, { email: 't-r-15@ejemplo.com', role: 'admin' });
  await page.goto(`/admin/content/${CLAVE}`);

  // Con espera: el iframe no recibe su dirección hasta que el panel escucha (T-351-20).
  const iframe = page.locator('iframe[title="Vista previa de tu web"]');
  await expect(iframe).toHaveAttribute('src', /^\/preview\?token=/, { timeout: 15_000 });
  await expect(iframe).not.toHaveAttribute('src', /unocms_preview/);
});

/**
 * T-351-19: **la vista previa enseña lo que se está editando** (spec 21).
 *
 * Los casos finos están en `tests/ui/lugares.test.tsx`, con una maqueta de mentira. Aquí se
 * comprueba lo que allí no se puede: que un navegador de verdad acaba enseñando la pregunta, y que
 * al hacerlo **no mueve la página del panel**. Con `scrollIntoView` la movería, porque el iframe es
 * del mismo origen — y sería el formulario saltando mientras alguien escribe en él.
 */
test('T-351-19: abre la vista previa en lo que se edita, sin mover el panel', async ({ page }) => {
  const claves = Array.from({ length: 12 }, (_, i) => `faqs.t-351-19-${String(i)}`);
  const editada = claves[8]!;
  const parrafos = Array.from({ length: 6 }, () => ({
    type: 'paragraph',
    content: [{ type: 'text', text: 'Una respuesta larga. '.repeat(20) }],
  }));

  for (const [i, clave] of claves.entries()) {
    ejecutarSql(
      `insert into content_entries (key, type, draft, published, status, sort_order)
       values ($1, 'faqs', $2::jsonb, $2::jsonb, 'published', $3)
       on conflict do nothing`,
      [
        clave,
        JSON.stringify({
          question: `Pregunta T-351 ${String(i)}`,
          answer: { type: 'doc', content: parrafos },
        }),
        1000 + i,
      ]
    );
  }

  try {
    // Baja a propósito: la vista previa se sale por abajo, así que si el desplazamiento del iframe
    // se escapara a la página, habría sitio de sobra para que se notase.
    await page.setViewportSize({ width: 1280, height: 420 });
    await crearYEntrar(page, { email: 't-351-19@ejemplo.com', role: 'admin' });
    await page.goto(`/admin/content/${editada}`);

    const marco = page.frameLocator('iframe[title="Vista previa de tu web"]');
    const pregunta = marco.getByText('Pregunta T-351 8', { exact: true });
    const estaALaVista = () =>
      pregunta.evaluate((nodo) => {
        const caja = nodo.getBoundingClientRect();
        return caja.top >= 0 && caja.bottom <= window.innerHeight;
      });

    await expect.poll(estaALaVista, { timeout: 15_000 }).toBe(true);

    // Se va a otra parte a mano, y al escribir vuelve.
    await marco.locator('main').evaluate(() => {
      window.scrollTo(0, 0);
    });
    expect(await estaALaVista()).toBe(false);

    const antes = await page.evaluate(() => window.scrollY);
    await page.getByLabel(/Pregunta/).fill('Pregunta T-351 8 cambiada');
    const cambiada = marco.getByText('Pregunta T-351 8 cambiada', { exact: true });
    await expect
      .poll(() =>
        cambiada.evaluate((nodo) => {
          const caja = nodo.getBoundingClientRect();
          return caja.top >= 0 && caja.bottom <= window.innerHeight;
        })
      )
      .toBe(true);

    expect(await page.evaluate(() => window.scrollY)).toBe(antes);
  } finally {
    ejecutarSql(`delete from content_entries where key like 'faqs.t-351-19-%'`);
  }
});

/**
 * T-351-21: el iframe mide 1280 px antes de encogerse, y ese ancho hacía crecer su columna, que ya
 * no volvía a encoger. Lo que quedaba fuera de la ventana eran el borde derecho de la web y los
 * botones de tamaño. Solo se ve con un navegador que maquete: jsdom mide cero en todas partes.
 */
test('T-351-21: la vista previa cabe en su columna', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 950 });
  await crearYEntrar(page, { email: 't-351-21@ejemplo.com', role: 'admin' });
  await page.goto(`/admin/content/${CLAVE}`);

  const movil = page.getByRole('button', { name: 'Móvil', exact: true });
  await expect(movil).toBeInViewport({ ratio: 1, timeout: 15_000 });
  // 0,99 y no 1: el iframe va encogido con `transform` y sus bordes caen en medio de un píxel.
  await expect(page.locator('iframe[title="Vista previa de tu web"]')).toBeInViewport({
    ratio: 0.99,
  });
});
