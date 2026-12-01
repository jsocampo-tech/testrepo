/**
 * Convierte los originales de assets/ en derivados ligeros dentro de public/media/.
 *
 * Las fotos de WhatsApp pesan poco, pero hay originales de camara de hasta 4,7 MB
 * y 6528px de ancho. Servir eso tal cual arruina la experiencia con datos moviles.
 *
 *   node scripts/optimizar.mjs
 */
import sharp from "sharp";
import { mkdir, readdir, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const ejecutar = promisify(execFile);

const RAIZ = process.cwd();
const ORIGEN_FOTOS = path.join(RAIZ, "assets", "fotos_juntos");
const ORIGEN_AUDIO = path.join(RAIZ, "assets", "audio");

const DESTINO = path.join(RAIZ, "public", "media");
const DESTINO_FOTOS = path.join(DESTINO, "fotos");
const DESTINO_AUDIO = path.join(DESTINO, "audio");

// A peticion de Sebastian, todo en la mas alta calidad. 2560 cubre la pantalla
// entera del iPad a densidad 2 (2360 px) y 92 es indistinguible del original;
// por encima solo se gana peso. No se sirven los originales de 6528 px porque
// cada uno descomprimido ocupa 170 MB de memoria, y el A13 cerraria Safari.
const LADO_MAXIMO = 2560;
const CALIDAD = 92;

/**
 * Orden explicito y congelado de las fotos.
 *
 * IMPORTANTE: estos numeros son los de hoja_de_contactos.jpg, que es sobre la
 * que Sebastian eligio los capitulos. No reordenar: PowerShell y Node ordenan
 * "IMG-" e "IMG_" al reves, y confiar en el orden por defecto rompe el reparto.
 */
const ORDEN_FOTOS = [
  "IMG_20260620_135222.jpg.jpeg",
  "IMG-20260213-WA0030.jpg.jpeg",
  "IMG-20260213-WA0034.jpg.jpeg",
  "IMG-20260213-WA0038.jpg.jpeg",
  "IMG-20260213-WA0041.jpg.jpeg",
  "IMG-20260213-WA0059.jpg.jpeg",
  "IMG-20260213-WA0071.jpg.jpeg",
  "IMG-20260213-WA0086.jpg.jpeg",
  "IMG-20260213-WA0098.jpg.jpeg",
  "IMG-20260213-WA0105.jpg.jpeg",
  "IMG-20260213-WA0106.jpg.jpeg",
  "IMG-20260213-WA0128.jpg.jpeg",
  "IMG-20260213-WA0134.jpg.jpeg",
  "IMG-20260213-WA0135.jpg.jpeg",
  "IMG-20260213-WA0140.jpg.jpeg",
  "IMG-20260213-WA0141.jpg.jpeg",
  "IMG-20260213-WA0145.jpg.jpeg",
  "IMG-20260213-WA0149.jpg.jpeg",
  "IMG-20260213-WA0160.jpg.jpeg",
  "IMG-20260213-WA0161.jpg.jpeg",
  "IMG-20260213-WA0166.jpg.jpeg",
  "IMG-20260213-WA0170.jpg.jpeg",
  "IMG-20260213-WA0190.jpg.jpeg",
  "IMG-20260717-WA0092.jpg.jpeg",
  "IMG-20260717-WA0117.jpg.jpeg",
];

/** Miniatura minuscula en base64 que se pinta mientras carga la foto real. */
async function generarPlaceholder(entrada) {
  const buffer = await sharp(entrada)
    .rotate()
    .resize(16, 16, { fit: "inside" })
    .webp({ quality: 30 })
    .toBuffer();
  return `data:image/webp;base64,${buffer.toString("base64")}`;
}

async function procesarFotos() {
  await mkdir(DESTINO_FOTOS, { recursive: true });
  const enDisco = new Set(await readdir(ORIGEN_FOTOS));
  const faltantes = ORDEN_FOTOS.filter((f) => !enDisco.has(f));
  if (faltantes.length) {
    throw new Error(
      `ORDEN_FOTOS menciona archivos que no estan en assets/fotos_juntos:\n  ${faltantes.join("\n  ")}`
    );
  }
  const sobrantes = [...enDisco].filter((f) => !ORDEN_FOTOS.includes(f));
  if (sobrantes.length) {
    throw new Error(
      `Hay fotos nuevas sin numerar. Anadelas a ORDEN_FOTOS y regenera la hoja de contactos:\n  ${sobrantes.join("\n  ")}`
    );
  }

  const archivos = ORDEN_FOTOS;
  const manifiesto = [];

  for (let i = 0; i < archivos.length; i++) {
    const numero = i + 1;
    const origen = path.join(ORIGEN_FOTOS, archivos[i]);
    const nombre = `foto-${String(numero).padStart(2, "0")}.webp`;
    const destino = path.join(DESTINO_FOTOS, nombre);

    const imagen = sharp(origen).rotate();
    const meta = await imagen.metadata();

    await imagen
      .resize(LADO_MAXIMO, LADO_MAXIMO, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: CALIDAD })
      .toFile(destino);

    const { size } = await stat(destino);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(meta.width, meta.height));

    manifiesto.push({
      numero,
      src: `/media/fotos/${nombre}`,
      ancho: Math.round(meta.width * escala),
      alto: Math.round(meta.height * escala),
      vertical: meta.height > meta.width,
      blur: await generarPlaceholder(origen),
      original: archivos[i],
    });

    console.log(
      `  ${String(numero).padStart(2)} ${nombre}  ${(size / 1024).toFixed(0)} KB`
    );
  }

  return manifiesto;
}

/**
 * Cada cancion de assets/audio y el nombre con que sale en public/media/audio.
 *
 * El orden en que suenan no es este: es el de `musica.canciones` en
 * content/relacion.ts. Esto solo da nombres limpios a los que vienen de YouTube.
 */
const CANCIONES = {
  "Stephen Sanchez - Until I Found You (Official Video) - StephenSanchezVEVO (youtube).mp3":
    "until-i-found-you.mp3",
  "Elliot James Reay - I Think They Call This Love (Official Music Video) - Elliot James Reay (youtube).mp3":
    "i-think-they-call-this-love.mp3",
  "Gigi Perez - Sailor Song (Official Music Video) - geeguscrustVEVO (youtube).mp3":
    "sailor-song.mp3",
  "Peter Gabriel - The Book of Love - Peter Gabriel (youtube).mp3":
    "the-book-of-love.mp3",
  "I Wanna Be Yours - Arctic Monkeys (youtube).mp3":
    "i-wanna-be-yours.mp3",
};

async function procesarAudio() {
  if (!existsSync(ORIGEN_AUDIO)) return [];
  await mkdir(DESTINO_AUDIO, { recursive: true });

  const enDisco = (await readdir(ORIGEN_AUDIO)).filter((f) =>
    /\.(mp3|m4a|wav|ogg|opus|mp4|webm)$/i.test(f)
  );
  const faltantes = Object.keys(CANCIONES).filter((f) => !enDisco.includes(f));
  if (faltantes.length) {
    throw new Error(
      `CANCIONES menciona archivos que no estan en assets/audio:\n  ${faltantes.join("\n  ")}`
    );
  }
  const sobrantes = enDisco.filter((f) => !(f in CANCIONES));
  if (sobrantes.length) {
    throw new Error(
      `Hay canciones nuevas sin nombre. Anadelas a CANCIONES y a musica.canciones:\n  ${sobrantes.join("\n  ")}`
    );
  }

  const manifiesto = [];

  for (const [fuente, nombre] of Object.entries(CANCIONES)) {
    const destino = path.join(DESTINO_AUDIO, nombre);

    // A 320 kbps, lo mismo que traen los originales: a peticion de Sebastian,
    // todo en la mas alta calidad. Hay que recomprimir de todas formas para
    // poder recortar el final, y a menos se perderia algo en cascos.
    //
    // El -vn descarta la imagen por si la fuente es un video. El filtro quita
    // el silencio del final (hasta 9 s en las que salen de un videoclip): en
    // una lista, eso suena a que la musica se ha acabado. Se hace dando la
    // vuelta al audio porque silenceremove solo sabe recortar por delante.
    await ejecutar("ffmpeg", [
      "-y", "-i", path.join(ORIGEN_AUDIO, fuente),
      "-vn",
      "-af", "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.3,areverse",
      "-c:a", "libmp3lame", "-b:a", "320k",
      destino,
    ]);

    const { size } = await stat(destino);
    console.log(`  ${nombre}  ${(size / 1024 / 1024).toFixed(1)} MB`);
    manifiesto.push({ src: `/media/audio/${nombre}`, original: fuente });
  }

  return manifiesto;
}

console.log("\nFotos");
const fotos = await procesarFotos();

console.log("\nCanciones");
const canciones = await procesarAudio();

await writeFile(
  path.join(RAIZ, "content", "medios.json"),
  JSON.stringify({ fotos, canciones }, null, 2),
  "utf8"
);

console.log(`\nListo. ${fotos.length} fotos, ${canciones.length} canciones.`);
console.log("Manifiesto en content/medios.json\n");
