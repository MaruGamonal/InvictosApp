import { test, expect, type Page } from '@playwright/test';
import { leerEscenario } from './_escenario';
import { iniciarSesion } from './_sesion';

/**
 * Las pantallas que ninguna prueba de punta a punta abría (validación
 * funcional, gap 15: `docs/contexto/validacion-funcional-2026-11-30.md`).
 *
 * Igual que `gestionDelTorneo.spec.ts`, no afirman gran cosa de cada
 * una a propósito: lo primero que tiene que pasar es que **se
 * rendericen** —que no exploten en la frontera cliente/servidor, que es
 * lo que ninguna unitaria ve— y que muestren lo que las define.
 */

const escenario = leerEscenario();
const t = escenario.torneoId;
const equipo = escenario.equipoDelCapitanId;

async function sinErrorDeServidor(pagina: Page) {
  await expect(pagina.locator('body')).not.toContainText('Application error');
  await expect(pagina.locator('body')).not.toContainText('server-side exception');
}

test.describe('públicas, sin cuenta', () => {
  const casos: Array<{ ruta: string; titulo: RegExp }> = [
    // Las pestañas del torneo llevan el nombre del torneo como título.
    { ruta: `/torneo/${t}/estadisticas`, titulo: new RegExp(escenario.torneoNombre) },
    { ruta: `/torneo/${t}/reglamento`, titulo: new RegExp(escenario.torneoNombre) },
    { ruta: `/equipo/${equipo}/ranking`, titulo: /ranking/i },
    { ruta: '/recuperar-password', titulo: /recuperar acceso/i },
    { ruta: '/restablecer-password', titulo: /contraseña|enlace/i },
    // Sin el token del correo: tiene que decir que el enlace está incompleto, no romperse.
    { ruta: '/restablecer-password/confirmar', titulo: /enlace está incompleto|contraseña/i },
    { ruta: '/acceso/confirmar', titulo: /enlace está incompleto|confirm/i },
    { ruta: '/auth/error', titulo: /enlace no funcionó/i },
    { ruta: '/cuenta-creada', titulo: /cuenta creada/i },
  ];

  for (const { ruta, titulo } of casos) {
    test(`${ruta} se arma`, async ({ page }) => {
      const respuesta = await page.goto(ruta);
      expect(respuesta?.status()).toBeLessThan(500);
      await sinErrorDeServidor(page);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(titulo);
    });
  }
});

test.describe('con sesión', () => {
  test('la invitación pendiente se puede responder', async ({ context, baseURL, page }) => {
    await iniciarSesion(context, escenario.usuarios.invitadoId, { baseUrl: baseURL! });
    await page.goto(`/equipo/${equipo}/invitacion`);
    await sinErrorDeServidor(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/te invita/i);
    await expect(page.getByRole('button', { name: /aceptar/i })).toBeVisible();
  });

  test('el capitán ve qué pasa si da de baja a su equipo', async ({ context, baseURL, page }) => {
    await iniciarSesion(context, escenario.usuarios.capitanId, { baseUrl: baseURL! });
    await page.goto(`/torneo/${t}/equipo/${equipo}/baja`);
    await sinErrorDeServidor(page);
    await expect(page).toHaveURL(new RegExp(`/equipo/${equipo}/baja`));
    await expect(page.getByText(/dar de baja/i).first()).toBeVisible();
  });

  test('el armado de un torneo ya publicado manda a su gestión', async ({
    context,
    baseURL,
    page,
  }) => {
    await iniciarSesion(context, escenario.usuarios.titularId, { baseUrl: baseURL! });
    await page.goto(`/torneo/${t}/crear/publicar`);
    await sinErrorDeServidor(page);
    await expect(page).toHaveURL(new RegExp(`/torneo/${t}/gestionar`));
  });

  test('el paso de reglamento del armado se abre', async ({ context, baseURL, page }) => {
    await iniciarSesion(context, escenario.usuarios.titularId, { baseUrl: baseURL! });
    const respuesta = await page.goto(`/torneo/${t}/crear/reglamento`);
    expect(respuesta?.status()).toBeLessThan(500);
    await sinErrorDeServidor(page);
  });
});

/**
 * Gap 12: una pantalla con sesión, abierta sin sesión, manda a ingresar
 * **diciendo a dónde volver**. El caso que lo motivó es el enlace de la
 * notificación de una invitación abierto con la sesión vencida.
 */
test.describe('volver tras ingresar', () => {
  test('sin sesión, la invitación manda a ingresar con volverA', async ({ page }) => {
    await page.goto(`/equipo/${equipo}/invitacion`);
    await expect(page).toHaveURL(
      new RegExp(`/ingresar\\?volverA=${encodeURIComponent(`/equipo/${equipo}/invitacion`)}`),
    );
  });

  test('un volverA a otro sitio se ignora', async ({ page }) => {
    await page.goto('/ingresar?volverA=%2F%2Fsitio-malo.com');
    const enlaceCrear = page.getByRole('link', { name: /creala/i });
    await expect(enlaceCrear).not.toHaveAttribute('href', /volverA/);
  });
});
