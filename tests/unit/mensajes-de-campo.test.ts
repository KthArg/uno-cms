import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldsFromZod } from '@/cms/actions/pipeline';
import { s } from '@/cms/core/config';
import { SETTINGS_SCHEMAS } from '@/cms/core/esquemas-de-ajustes';
import { draftSchema, strictSchema } from '@/cms/core/schema-gen';

/**
 * T-353-2 y T-353-3: lo que lee quien edita cuando un campo no vale.
 *
 * El texto sale de traducir los códigos de error de zod, y zod los cambió de nombre al pasar de
 * la 3 a la 4. Esa traducción **no falla cuando se queda vieja**: cae en el respaldo genérico y el
 * panel dice «Revisa este campo» donde decía «Este campo es obligatorio». Por eso aquí está cada
 * tipo de fallo con su ruta y su frase exactas. Se escribieron y pasaron con zod 3 antes de subir;
 * donde la 4 hace otra cosa, el caso lo dice.
 */

function campos(esquema: z.ZodType, valor: unknown) {
  const resultado = esquema.safeParse(valor);
  if (resultado.success) throw new Error('El valor tenía que ser rechazado y ha pasado.');
  return fieldsFromZod(resultado.error, valor);
}

const objeto = s.object({
  titulo: s.text({ label: 'Título', required: true, min: 3, max: 5 }),
  nota: s.number({ label: 'Nota', min: 1, max: 5, integer: true }),
  tono: s.select({
    label: 'Tono',
    options: [
      { label: 'Claro', value: 'claro' },
      { label: 'Oscuro', value: 'oscuro' },
    ],
  }),
  enlace: s.link({ label: 'Enlace' }),
  color: s.color({ label: 'Color' }),
  foto: s.image({ label: 'Foto' }),
  cuerpo: s.richtext({ label: 'Cuerpo' }),
});

const OBLIGATORIO = 'Este campo es obligatorio.';
const REVISA = 'Revisa este campo.';
const FORMATO = 'Revisa el formato de este campo.';

describe('T-353-2 — los mensajes de las entradas de una action', () => {
  const texto = z.object({ campo: z.string().trim().min(1).max(5) });

  it.each([
    ['falta el campo', texto, {}, OBLIGATORIO],
    ['el campo llega como undefined', texto, { campo: undefined }, OBLIGATORIO],
    ['texto vacío', texto, { campo: '' }, OBLIGATORIO],
    ['solo espacios', texto, { campo: '   ' }, OBLIGATORIO],
    ['texto largo', texto, { campo: 'abcdef' }, 'Se ha pasado de largo: máximo 5.'],
    ['otro tipo', texto, { campo: 42 }, REVISA],
    ['null no es que falte', texto, { campo: null }, REVISA],
    [
      'texto corto',
      z.object({ campo: z.string().min(6) }),
      { campo: 'abc' },
      'Se ha quedado corto: mínimo 6.',
    ],
    [
      // El mínimo es 1, pero de un número: 0 no es «no lo has rellenado».
      'número bajo',
      z.object({ campo: z.number().int().min(1) }),
      { campo: 0 },
      'Se ha quedado corto: mínimo 1.',
    ],
    ['número con decimales', z.object({ campo: z.number().int() }), { campo: 1.5 }, REVISA],
    [
      'correo',
      z.object({ campo: z.string().email() }),
      { campo: 'ana' },
      'Escribe un correo válido.',
    ],
    [
      'dirección',
      z.object({ campo: z.string().url() }),
      { campo: 'ana' },
      'Escribe una dirección válida.',
    ],
    ['identificador', z.object({ campo: z.string().uuid() }), { campo: 'ana' }, FORMATO],
    [
      'opción de una lista',
      z.object({ campo: z.enum(['a', 'b']) }),
      { campo: 'c' },
      'Elige una de las opciones disponibles.',
    ],
    [
      'lista larga',
      z.object({ campo: z.array(z.string()).max(1) }),
      { campo: ['a', 'b'] },
      'Se ha pasado de largo: máximo 1.',
    ],
  ])('%s', (_caso, esquema, valor, mensaje) => {
    expect(campos(esquema, valor)).toEqual([{ path: 'campo', message: mensaje }]);
  });

  it('una lista en vez de un texto dice primero que revise el campo', () => {
    // Zod 4 añade detrás un segundo problema, porque una lista también tiene longitud; zod 3 daba
    // solo este. Desde el panel no se puede mandar una lista en un campo de texto.
    expect(campos(texto, { campo: [] })[0]).toEqual({ path: 'campo', message: REVISA });
  });

  it('la ruta llega hasta el elemento de una lista', () => {
    const esquema = z.object({ claves: z.array(z.string().min(1)) });
    expect(campos(esquema, { claves: ['a', '', undefined] })).toEqual([
      { path: 'claves.1', message: OBLIGATORIO },
      { path: 'claves.2', message: OBLIGATORIO },
    ]);
  });

  it('una entrada que no es ni un objeto no rompe la traducción', () => {
    expect(campos(texto, null)).toEqual([{ path: '', message: REVISA }]);
    expect(campos(texto, undefined)).toEqual([{ path: '', message: OBLIGATORIO }]);
  });
});

describe('T-353-2 — los mensajes del contenido', () => {
  const foto = { mediaId: 'm', url: 'https://ejemplo.com/a.png', alt: 'Una foto' };

  it.each([
    ['texto corto', { titulo: 'ab' }, 'titulo', 'Se ha quedado corto: mínimo 3.'],
    ['texto largo', { titulo: 'abcdef' }, 'titulo', 'Se ha pasado de largo: máximo 5.'],
    ['número alto', { nota: 6 }, 'nota', 'Se ha pasado de largo: máximo 5.'],
    ['número con decimales', { nota: 1.5 }, 'nota', REVISA],
    ['color', { color: 'rojo' }, 'color', FORMATO],
    ['opción', { tono: 'azul' }, 'tono', 'Valor no válido. Opciones: claro, oscuro.'],
    [
      'foto sin texto',
      { foto: { ...foto, alt: ' ' } },
      'foto.alt',
      'Describe la imagen para quien no puede verla.',
    ],
    ['foto sin url', { foto: { mediaId: 'm', alt: 'x' } }, 'foto.url', OBLIGATORIO],
    [
      'foto de otro sitio',
      { foto: { ...foto, url: 'javascript:alert(1)' } },
      'foto.url',
      'La imagen tiene que venir de la biblioteca.',
    ],
    [
      'cuerpo que no es un documento',
      { cuerpo: { type: 'x', content: [] } },
      'cuerpo.type',
      REVISA,
    ],
    [
      'título de nivel 1',
      { cuerpo: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 } }] } },
      'cuerpo.content.0.attrs.level',
      'Solo se permiten encabezados de nivel 2 a 4.',
    ],
    ['clave que no existe', { inventada: 1 }, '', REVISA],
  ])('%s', (_caso, valor, path, message) => {
    expect(campos(draftSchema(objeto), valor)).toEqual([{ path, message }]);
  });

  it('al publicar, un campo obligatorio vacío falla por corto y por vacío, en ese orden', () => {
    expect(campos(strictSchema(objeto), { titulo: '' })).toEqual([
      { path: 'titulo', message: 'Se ha quedado corto: mínimo 3.' },
      { path: 'titulo', message: 'Completa «Título» antes de publicar.' },
    ]);
  });

  it('al publicar, un campo obligatorio que falta se dice una sola vez', () => {
    expect(campos(strictSchema(objeto), {})).toEqual([{ path: 'titulo', message: OBLIGATORIO }]);
  });

  it('varios fallos salen en el orden de los campos', () => {
    const valor = { color: 'rojo', nota: 9, titulo: 'ab' };
    expect(campos(draftSchema(objeto), valor).map((c) => c.path)).toEqual([
      'titulo',
      'nota',
      'color',
    ]);
  });

  it('los ajustes', () => {
    expect(campos(SETTINGS_SCHEMAS.site, { siteName: ' ' })).toEqual([
      { path: 'siteName', message: OBLIGATORIO },
    ]);
    expect(campos(SETTINGS_SCHEMAS.seo, { ogImageUrl: 'javascript:alert(1)' })).toEqual([
      { path: 'ogImageUrl', message: 'Usa una ruta interna o una dirección http(s).' },
    ]);
  });
});

describe('T-353-3 — ningún mensaje devuelve lo que se recibió', () => {
  const malo = '<script>ojo</script>';

  it.each([
    ['enum', z.object({ campo: z.enum(['a', 'b']) }), { campo: malo }],
    ['uuid', z.object({ campo: z.string().uuid() }), { campo: malo }],
    ['clave de más', z.object({}).strict(), { [malo]: 1 }],
    ['literal', z.object({ campo: z.literal('a') }), { campo: malo }],
  ])('%s', (_caso, esquema, valor) => {
    expect(JSON.stringify(campos(esquema, valor))).not.toContain('script');
  });
});

describe('T-353-4 — los valores por defecto', () => {
  const documento = {
    type: 'doc' as const,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] }],
  };

  it('el valor por defecto no comparte referencia con la configuración', () => {
    const esquema = draftSchema(
      s.object({ cuerpo: s.richtext({ label: 'C', default: documento }) })
    );
    const salida = esquema.parse({}) as { cuerpo: typeof documento };

    expect(salida.cuerpo).toEqual(documento);
    // Con una referencia compartida, tocar este borrador cambiaría el de todos los siguientes.
    expect(salida.cuerpo.content[0]).not.toBe(documento.content[0]);
  });

  it('un valor por defecto que no vale se rechaza en vez de guardarse', () => {
    const esquema = draftSchema(s.object({ c: s.text({ label: 'C', default: 'abcdef', max: 3 }) }));
    expect(esquema.safeParse({}).success).toBe(false);
  });
});
