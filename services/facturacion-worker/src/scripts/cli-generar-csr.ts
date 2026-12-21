/**
 * Genera la clave privada y el pedido de certificado (CSR) para subir a ARCA.
 * La clave privada queda en certs/ y NUNCA se sube a ARCA ni al repo.
 *
 *   npm run cert:csr -- --alias alcohnfacturacion --razon-social "Nombre como figura en ARCA"
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import forge from 'node-forge';
import { workerRoot } from '../config.js';
import { arg, run } from './_cli.js';

run(async (cfg) => {
  const alias = arg('alias') || 'alcohnfacturacion';
  const razonSocial = arg('razon-social');
  if (!razonSocial) throw new Error('Falta --razon-social "<como figura en ARCA>"');
  if (!/^[a-z0-9]+$/i.test(alias)) throw new Error('--alias: solo letras y números (WSASS no acepta guiones)');

  const dir = path.join(workerRoot, 'certs');
  const keyPath = path.join(dir, `${cfg.env}.key`);
  const csrPath = path.join(dir, `${cfg.env}.csr`);
  if (existsSync(keyPath)) {
    throw new Error(`Ya existe ${keyPath}. No se pisa una clave privada: borrala a mano si de verdad querés generar otra.`);
  }

  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  const key = forge.pki.privateKeyFromPem(privateKey) as forge.pki.rsa.PrivateKey;
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  csr.setSubject([
    { shortName: 'C', value: 'AR' },
    { shortName: 'O', value: razonSocial },
    { shortName: 'CN', value: alias },
    { type: '2.5.4.5', value: `CUIT ${cfg.cuit}` }, // serialNumber
  ]);
  csr.sign(key, forge.md.sha256.create());

  await mkdir(dir, { recursive: true });
  await writeFile(keyPath, privateKey, { mode: 0o600 });
  await writeFile(csrPath, forge.pki.certificationRequestToPem(csr));

  const donde = cfg.env === 'produccion' ? '"Administración de Certificados Digitales"' : 'WSASS ("Nuevo certificado")';
  console.log(`\n✔ Clave privada: ${keyPath}  (no compartir, no subir a ningún lado)`);
  console.log(`✔ Pedido de certificado: ${csrPath}`);
  console.log(`\nSiguiente paso: subir el .csr en ARCA → ${donde},`);
  console.log(`guardar el certificado que devuelve como certs/${cfg.env}.crt y autorizarlo para el servicio "wsfe".`);
});
