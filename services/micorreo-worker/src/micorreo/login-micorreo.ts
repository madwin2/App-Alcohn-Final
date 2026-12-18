import type { Page, Response } from 'playwright';
import type { WorkerConfig } from '../config.js';
import {
  isLikelyLoggedIn,
  isLoginError,
  isRecaptchaUnreachable,
  isSecurityVerificationError,
  isTransientSessionError,
  saveArtifacts,
} from './browser-helpers.js';

const DEFAULT_LOGIN_ATTEMPTS = 3;
const RECAPTCHA_SITE_KEY = '6LdhZrItAAAAAGShu_w8_gjXC3ho6UGgLQDzJHFR';
const RECAPTCHA_RETRY_WAIT_MS = 15_000;

export const TUNNEL_UNREACHABLE_MESSAGE =
  'El túnel de la oficina no responde: el navegador del worker no pudo conectarse a Google (reCAPTCHA). ' +
  'Reintentá en un minuto. Si sigue, revisá el servicio del túnel en la PC de la oficina.';

async function bodyText(page: Page): Promise<string> {
  return page.locator('body').innerText().catch(() => '');
}

async function gotoLoginPage(page: Page, loginUrl: string, config: WorkerConfig['micorreo']): Promise<boolean> {
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: config.timeoutMs });
  await page.waitForLoadState('networkidle', { timeout: config.timeoutMs }).catch(() => undefined);
  // Esperar hidratación del SPA (MUI) + script reCAPTCHA v3.
  await page
    .locator('input[name="email"], #formLogin input[name="email"]')
    .first()
    .waitFor({ state: 'visible', timeout: Math.min(config.timeoutMs, 20_000) })
    .catch(() => undefined);
  return waitForRecaptchaReady(page, config.timeoutMs);
}

/** Portal renovado (React/MUI). La URL vieja redirige acá. */
export const MICORREO_LANDING_URL = 'https://micorreo.correoargentino.com.ar/landing';

function loginAttemptsFromEnv(): number {
  const n = Number(process.env.MICORREO_LOGIN_MAX_RETRIES || DEFAULT_LOGIN_ATTEMPTS);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 5) : DEFAULT_LOGIN_ATTEMPTS;
}

/** MiCorreo muestra este texto en la misma pantalla de login; el 2.º intento cierra la sesión anterior. */
export function isActiveSessionConflictMessage(text: string): boolean {
  return /tiene una sesi[oó]n activa/i.test(text) && /intente nuevamente|intenta nuevamente/i.test(text);
}

type LoginApiOutcome =
  | { kind: 'ok' }
  | { kind: 'session_conflict' }
  | { kind: 'recaptcha_rejected' }
  | { kind: 'credentials' }
  | { kind: 'http'; status: number; error?: string }
  | { kind: 'none' };

function classifyLoginApiResponse(status: number, body: unknown): LoginApiOutcome {
  const error =
    body && typeof body === 'object' && 'error' in body
      ? String((body as { error?: unknown }).error || '')
      : '';

  if (status >= 200 && status < 300) return { kind: 'ok' };
  if (status === 409 || /AnotherSessionActive/i.test(error)) return { kind: 'session_conflict' };
  if (status === 403 || /RecaptchaRejected/i.test(error)) return { kind: 'recaptcha_rejected' };
  if (status === 401 || /InvalidCredential|Unauthorized|credencial/i.test(error)) {
    return { kind: 'credentials' };
  }
  return { kind: 'http', status, error: error || undefined };
}

/** Cierra modales Bootstrap / MUI que bloquean el formulario de login. */
async function dismissBlockingModals(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const visibleModal = page.locator('.modal.show, [role="dialog"]').first();
    if (!(await visibleModal.isVisible().catch(() => false))) break;

    const closeBtn = visibleModal.locator(
      'button.btn-close, button[data-bs-dismiss="modal"], .close, [aria-label="Close"], [aria-label="Cerrar"]',
    );
    if (await closeBtn.first().isVisible().catch(() => false)) {
      await closeBtn.first().click({ force: true });
    } else {
      await page.keyboard.press('Escape');
    }
    await page.waitForTimeout(400);
  }
}

/** Formulario de login: legacy `#formLogin` o portal MUI (`input[name=email|password]`). */
function loginFormLocator(page: Page) {
  const legacy = page.locator('#formLogin');
  const mui = page.locator('form').filter({ has: page.locator('input[name="password"]') });
  return legacy.or(mui).first();
}

async function isLoginFormVisible(page: Page): Promise<boolean> {
  if (await page.locator('#formLogin').isVisible().catch(() => false)) return true;

  const email = page.locator('input[name="email"]').first();
  const password = page.locator('input[name="password"][type="password"]').first();
  return (
    (await email.isVisible().catch(() => false)) && (await password.isVisible().catch(() => false))
  );
}

async function hasAuthAccessToken(page: Page): Promise<boolean> {
  return page
    .evaluate(() => Boolean(localStorage.getItem('auth_access_token')))
    .catch(() => false);
}

async function waitForRecaptchaReady(page: Page, timeoutMs: number): Promise<boolean> {
  try {
    await page.waitForFunction('Boolean(window.grecaptcha && window.grecaptcha.execute)', {
      timeout: Math.min(timeoutMs, 20_000),
    });
    await page.evaluate(`() => new Promise((resolve) => window.grecaptcha.ready(() => resolve()))`);
    return true;
  } catch {
    return false;
  }
}

async function typeLikeHuman(
  locator: ReturnType<Page['locator']>,
  value: string,
): Promise<void> {
  await locator.click({ clickCount: 3 });
  await locator.press('Control+A').catch(() => undefined);
  await locator.fill('');
  await locator.pressSequentially(value, { delay: 35 });
}

async function submitLoginForm(page: Page, config: WorkerConfig['micorreo']): Promise<void> {
  await dismissBlockingModals(page);

  const loginForm = loginFormLocator(page);
  await loginForm.waitFor({ state: 'visible', timeout: config.timeoutMs });

  const emailField = loginForm.locator('input[name="email"]').first();
  const passwordField = loginForm.locator('input[name="password"]').first();

  await emailField.scrollIntoViewIfNeeded();
  await emailField.waitFor({ state: 'visible', timeout: config.timeoutMs });
  await typeLikeHuman(emailField, config.user);

  await passwordField.waitFor({ state: 'visible', timeout: config.timeoutMs });
  await typeLikeHuman(passwordField, config.password);

  // Darle un instante al SPA para armar el token reCAPTCHA v3 antes del click.
  await page.waitForTimeout(700);

  const submitBtn = loginForm
    .locator('button[type="submit"]:has-text("Ingresar"), button:has-text("Ingresar")')
    .first();
  await submitBtn.scrollIntoViewIfNeeded();
  await submitBtn.click();
}

async function waitAfterLoginSubmit(page: Page, config: WorkerConfig['micorreo']): Promise<string> {
  // El portal nuevo autentica por API y puede no hacer full navigation.
  await Promise.race([
    page.waitForURL((url) => !/\/landing\/?$/i.test(url.pathname), { timeout: config.timeoutMs }),
    page.waitForFunction(() => Boolean(localStorage.getItem('auth_access_token')), {
      timeout: config.timeoutMs,
    }),
    page.waitForTimeout(Math.min(config.timeoutMs, 12_000)),
  ]).catch(() => undefined);

  await page.waitForLoadState('networkidle', { timeout: Math.min(config.timeoutMs, 15_000) }).catch(
    () => undefined,
  );
  await page.waitForTimeout(1500);
  return page.locator('body').innerText().catch(() => '');
}

async function confirmLoggedIn(page: Page, bodyText: string): Promise<boolean> {
  if (await hasAuthAccessToken(page)) return true;
  if (isLikelyLoggedIn(page.url(), bodyText)) return true;
  // Tras login exitoso el formulario de email/password desaparece.
  if (!(await isLoginFormVisible(page)) && /hola,|cerrar sesi[oó]n|mi saldo|mis env[ií]os/i.test(bodyText)) {
    return true;
  }
  return false;
}

function attachLoginApiWatcher(page: Page): { read: () => LoginApiOutcome; dispose: () => void } {
  let outcome: LoginApiOutcome = { kind: 'none' };

  const onResponse = async (res: Response) => {
    if (!/\/ed\/v2\/auth\/login\/?$/i.test(res.url())) return;
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    outcome = classifyLoginApiResponse(res.status(), body);
  };

  page.on('response', onResponse);
  return {
    read: () => outcome,
    dispose: () => page.off('response', onResponse),
  };
}

export async function loginMicorreo(page: Page, config: WorkerConfig['micorreo']): Promise<void> {
  const maxAttempts = loginAttemptsFromEnv();
  await page.setViewportSize({ width: 1400, height: 900 });

  const loginUrl = config.loginUrl || MICORREO_LANDING_URL;

  // Carga inicial única; los reintentos por sesión activa son en la misma página.
  let recaptchaReady = await gotoLoginPage(page, loginUrl, config);

  // Túnel lento o cortado: reCAPTCHA no cargó. Un solo reintento tras una pausa.
  if (!recaptchaReady) {
    console.warn(
      `[micorreo] reCAPTCHA no cargó (¿túnel oficina lento?). Recargo en ${RECAPTCHA_RETRY_WAIT_MS / 1000} s.`,
    );
    await page.waitForTimeout(RECAPTCHA_RETRY_WAIT_MS);
    recaptchaReady = await gotoLoginPage(page, loginUrl, config);
    if (!recaptchaReady && isRecaptchaUnreachable(await bodyText(page))) {
      throw new Error(TUNNEL_UNREACHABLE_MESSAGE);
    }
  }

  if (!recaptchaReady) {
    console.warn(
      `[micorreo] grecaptcha no listo (sitekey ${RECAPTCHA_SITE_KEY.slice(0, 8)}…). Sigo igual.`,
    );
  }

  let lastError = '';
  const watcher = attachLoginApiWatcher(page);

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (attempt > 1) {
        console.warn(
          `[micorreo] Login intento ${attempt}/${maxAttempts} en la misma página (reintento).`,
        );
        await page.waitForTimeout(1000);
      }

      const bodyBefore = await page.locator('body').innerText().catch(() => '');
      if (await confirmLoggedIn(page, bodyBefore)) {
        console.log('[micorreo] ← ya autenticado');
        return;
      }

      if (!(await isLoginFormVisible(page))) {
        const url = page.url();
        throw new Error(
          `No está visible el formulario de login (email/password). URL actual: ${url}. MiCorreo cambió la pantalla o redirigió.`,
        );
      }

      console.log(`[micorreo] → login intento ${attempt}/${maxAttempts}`);
      await submitLoginForm(page, config);
      const bodyAfter = await waitAfterLoginSubmit(page, config);
      const apiOutcome = watcher.read();

      if (await confirmLoggedIn(page, bodyAfter) || apiOutcome.kind === 'ok') {
        console.log('[micorreo] ← login OK');
        return;
      }

      if (apiOutcome.kind === 'credentials' || isLoginError(bodyAfter)) {
        throw new Error('Login rechazado: credenciales inválidas');
      }

      if (apiOutcome.kind === 'recaptcha_rejected' || isSecurityVerificationError(bodyAfter)) {
        lastError = 'reCAPTCHA rechazado (verificación de seguridad)';
        // En headless suele fallar siempre; un reintento corto por si fue fluke.
        if (attempt < maxAttempts) {
          await page.waitForTimeout(2000);
          continue;
        }
        if (!recaptchaReady) throw new Error(TUNNEL_UNREACHABLE_MESSAGE);
        throw new Error(
          'Login falló: MiCorreo rechazó reCAPTCHA (RecaptchaRejected). ' +
            'El worker debe correr con MICORREO_HEADLESS=false vía xvfb (start-micorreo.sh).',
        );
      }

      if (isRecaptchaUnreachable(bodyAfter)) {
        throw new Error(TUNNEL_UNREACHABLE_MESSAGE);
      }

      if (/captcha|robot/i.test(bodyAfter) && !isSecurityVerificationError(bodyAfter)) {
        throw new Error(
          'MiCorreo muestra captcha o verificación extra. Completá login manual una vez o pedí URL directa post-login.',
        );
      }

      const sessionConflict =
        apiOutcome.kind === 'session_conflict' ||
        isActiveSessionConflictMessage(bodyAfter) ||
        isTransientSessionError(bodyAfter);

      if (sessionConflict && attempt < maxAttempts) {
        lastError = 'sesión activa en otro dispositivo';
        await page.waitForTimeout(2500);
        continue;
      }

      if (sessionConflict) {
        lastError = 'sesión activa en otro dispositivo';
        break;
      }

      lastError =
        apiOutcome.kind === 'http'
          ? `login HTTP ${apiOutcome.status}${apiOutcome.error ? ` (${apiOutcome.error})` : ''}`
          : 'login sin confirmar pantalla autenticada';
      if ((await isLoginFormVisible(page)) && attempt < maxAttempts) {
        continue;
      }
    }
  } finally {
    watcher.dispose();
  }

  // Si reCAPTCHA nunca cargó, el login no puede pasar: la causa es la conexión, no MiCorreo.
  if (!recaptchaReady && lastError !== 'sesión activa en otro dispositivo') {
    throw new Error(TUNNEL_UNREACHABLE_MESSAGE);
  }

  throw new Error(
    lastError
      ? `Login falló tras ${maxAttempts} intentos (${lastError}). Revisá artifacts/ o cerrá sesiones MiCorreo en otros dispositivos.`
      : `Login incierto tras ${maxAttempts} intentos. Revisá capturas en artifacts/.`,
  );
}

export async function loginMicorreoWithArtifacts(
  page: Page,
  config: WorkerConfig['micorreo'],
  artifactsDir: string,
  label: string,
): Promise<void> {
  try {
    await loginMicorreo(page, config);
  } catch (error) {
    await saveArtifacts(page, artifactsDir, label);
    throw error;
  }
}
