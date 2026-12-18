import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { WorkerConfig } from '../config.js';
import {
  readPortalFeedback,
  saveArtifacts,
} from './browser-helpers.js';
import { loginMicorreo } from './login-micorreo.js';
import {
  navigateToMassUpload,
  waitForCsvFileInput,
  confirmCsvUpload,
  saveAfterSuccessfulImport,
  payWithAvailableBalance,
  isMassUploadReadyToPay,
  type PayWithBalanceResult,
  type SaveAfterImportResult,
} from './navigate-mass-upload.js';

export type UploadCsvInput = {
  csvContent: string;
  filename: string;
  orderId?: string;
  payAfterUpload?: boolean;
};

export type UploadCsvOutput = {
  portalText: string;
  artifactDir?: string;
  rowCount: number;
  payment?: PayWithBalanceResult;
  importSuccess: boolean;
  saveSuccess: boolean;
  saveMessage?: string;
};

let browserSingleton: Browser | null = null;

function launchProxy(config: WorkerConfig['micorreo']):
  | { server: string; username?: string; password?: string }
  | undefined {
  const server = config.proxyServer?.trim();
  if (!server) return undefined;
  const proxy: { server: string; username?: string; password?: string } = { server };
  if (config.proxyUsername) proxy.username = config.proxyUsername;
  if (config.proxyPassword) proxy.password = config.proxyPassword;
  return proxy;
}

async function getBrowser(config: WorkerConfig['micorreo']): Promise<Browser> {
  if (browserSingleton?.isConnected()) return browserSingleton;
  if (browserSingleton) {
    await browserSingleton.close().catch(() => undefined);
    browserSingleton = null;
  }
  const proxy = launchProxy(config);
  if (proxy) {
    console.log(`[micorreo] Playwright proxy: ${proxy.server}`);
  } else {
    console.warn(
      '[micorreo] Sin MICORREO_PROXY_SERVER — reCAPTCHA v3 suele rechazar la IP del VPS (usá el túnel oficina)',
    );
  }
  browserSingleton = await chromium.launch({
    headless: config.headless,
    slowMo: config.slowMoMs,
    proxy,
    args: [
      // reCAPTCHA v3 baja el score si detecta AutomationControlled.
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-dev-shm-usage',
    ],
  });
  browserSingleton.on('disconnected', () => {
    browserSingleton = null;
  });
  return browserSingleton;
}

async function applyStealthInit(context: BrowserContext): Promise<void> {
  await context.addInitScript(`
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    window.chrome = window.chrome || { runtime: {} };
  `);
}

export async function closeBrowser(): Promise<void> {
  if (browserSingleton) {
    await browserSingleton.close().catch(() => undefined);
    browserSingleton = null;
  }
}

async function saveStorageState(context: BrowserContext, workerConfig: WorkerConfig): Promise<void> {
  await mkdir(path.dirname(workerConfig.storageStatePath), { recursive: true });
  await context.storageState({ path: workerConfig.storageStatePath });
  console.log(`[micorreo] storageState guardado en ${workerConfig.storageStatePath}`);
}

async function login(page: Page, config: WorkerConfig['micorreo']): Promise<void> {
  await loginMicorreo(page, config);
}

async function uploadFileOnPage(
  page: Page,
  config: WorkerConfig['micorreo'],
  csvPath: string,
  payAfterUpload: boolean,
  artifactsDir: string,
): Promise<{ portalText: string; importSuccess: boolean; saveSuccess: boolean; saveMessage: string; payment?: PayWithBalanceResult }> {
  console.log('[micorreo] → enviosMasivos');
  await navigateToMassUpload(page, config);

  console.log('[micorreo] → buscando paso Carga de datos (CSV)');
  const fileSelector = await waitForCsvFileInput(page, config);

  console.log(`[micorreo] → subiendo archivo (${path.basename(csvPath)})`);
  await page.locator(fileSelector).first().setInputFiles(csvPath);
  await page.waitForLoadState('networkidle', { timeout: config.timeoutMs }).catch(() => undefined);
  await page.waitForTimeout(2500);

  await confirmCsvUpload(page, config);
  await page.waitForTimeout(2000);
  await confirmCsvUpload(page, config);

  const saveResult: SaveAfterImportResult = await saveAfterSuccessfulImport(page, config);
  console.log(
    `[micorreo] ← guardar: import=${saveResult.importSuccess} save=${saveResult.saveSuccess} ${saveResult.message.slice(0, 120)}`,
  );

  if (!saveResult.importSuccess) {
    return {
      portalText: saveResult.message,
      importSuccess: false,
      saveSuccess: false,
      saveMessage: saveResult.message,
    };
  }

  if (!saveResult.saveSuccess) {
    const readyToPay = await isMassUploadReadyToPay(page);
    if (!readyToPay) {
      return {
        portalText: saveResult.message,
        importSuccess: true,
        saveSuccess: false,
        saveMessage: saveResult.message,
      };
    }
    console.log('[micorreo] guardar no confirmado por texto, pero #pagar habilitado — sigue al pago');
    saveResult.saveSuccess = true;
    saveResult.message = 'Envío listo para pagar en MiCorreo.';
  }

  if (payAfterUpload) {
    await page.waitForTimeout(2500);
    console.log('[micorreo] → pagando con saldo disponible');
    const payment = await payWithAvailableBalance(page, config);
    console.log(`[micorreo] ← pago: ${payment.status} ${payment.message.slice(0, 120)}…`);
    if (payment.status !== 'paid') {
      await saveArtifacts(page, artifactsDir, 'payment_failed').catch(() => undefined);
    }
    return {
      portalText: payment.message,
      importSuccess: true,
      saveSuccess: true,
      saveMessage: saveResult.message,
      payment,
    };
  }

  await page.waitForTimeout(1000);
  const feedback = await readPortalFeedback(page, config.timeoutMs);
  console.log(`[micorreo] ← respuesta portal: ${feedback.slice(0, 120)}…`);
  return {
    portalText: feedback,
    importSuccess: true,
    saveSuccess: true,
    saveMessage: saveResult.message,
  };
}

export async function uploadCsvToMicorreo(
  workerConfig: WorkerConfig,
  input: UploadCsvInput,
): Promise<UploadCsvOutput> {
  const { micorreo: config, artifactsDir } = workerConfig;
  await mkdir(artifactsDir, { recursive: true });

  const tmpDir = path.join(artifactsDir, 'tmp');
  await mkdir(tmpDir, { recursive: true });
  const safeName = input.filename.replace(/[^\w.\-]+/g, '_') || 'carga.csv';
  const csvPath = path.join(tmpDir, safeName);
  await writeFile(csvPath, input.csvContent, 'utf8');

  const browser = await getBrowser(config);
  const contextOpts: Parameters<Browser['newContext']>[0] = {
    acceptDownloads: true,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    viewport: { width: 1400, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  };
  if (existsSync(workerConfig.storageStatePath)) {
    contextOpts.storageState = workerConfig.storageStatePath;
    console.log(`[micorreo] reusando storageState ${workerConfig.storageStatePath}`);
  }
  const context: BrowserContext = await browser.newContext(contextOpts);
  await applyStealthInit(context);
  const page = await context.newPage();
  page.setDefaultTimeout(config.timeoutMs);

  try {
    await login(page, config);
    await saveStorageState(context, workerConfig).catch((err) => {
      console.warn('[micorreo] no se pudo guardar storageState:', err);
    });
    const upload = await uploadFileOnPage(
      page,
      config,
      csvPath,
      input.payAfterUpload === true,
      artifactsDir,
    );
    return {
      portalText: upload.portalText,
      rowCount: input.csvContent.split(/\r?\n/).filter((l) => l.trim()).length - 1,
      importSuccess: upload.importSuccess,
      saveSuccess: upload.saveSuccess,
      saveMessage: upload.saveMessage,
      payment: upload.payment,
    };
  } catch (error) {
    const artifactDir = await saveArtifacts(page, artifactsDir, input.orderId || 'upload_error');
    const message = error instanceof Error ? error.message : String(error);
    const err = new Error(message) as Error & { artifactDir?: string };
    err.artifactDir = artifactDir;
    throw err;
  } finally {
    await context.close().catch(() => undefined);
  }
}
