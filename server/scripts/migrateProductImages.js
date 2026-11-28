
import { createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../db.js";
import { cloudinary } from "../cloudinary.js";

const UPLOAD_MODE = process.argv.includes("--upload");

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const imageDir = path.resolve(scriptDir, "../../public/images");

const backupDir = path.join(
  os.homedir(),
  "NOA-Fine-Jewelry-Backups"
);

const manifestPath = path.join(
  backupDir,
  "cloudinary-image-manifest.json"
);

async function loadManifest() {
  try {
    return JSON.parse(await readFile(manifestPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      return { images: {} };
    }
    throw error;
  }
}

async function saveManifest(manifest) {
  await mkdir(backupDir, { recursive: true });

  const tempPath = `${manifestPath}.${process.pid}.tmp`;

  await writeFile(
    tempPath,
    JSON.stringify(manifest, null, 2),
    "utf8"
  );

  await rename(tempPath, manifestPath);
}

async function migrate() {
  const [products, galleryImages] = await Promise.all([
    prisma.product.findMany({
      select: { image: true },
    }),
    prisma.productImage.findMany({
      select: { imagePath: true },
    }),
  ]);

  const references = [
    ...products.map((product) => product.image),
    ...galleryImages.map((image) => image.imagePath),
  ];

  const localPaths = [...new Set(
    references.filter(
      (value) =>
        typeof value === "string" &&
        value.startsWith("/images/")
    )
  )].sort();

  const manifest = await loadManifest();
  const plan = [];

  // Check every source file before attempting any upload.
  for (const reference of localPaths) {
    const filename = reference.slice("/images/".length);
    const fullPath = path.resolve(imageDir, filename);

    if (path.dirname(fullPath) !== imageDir) {
      throw new Error(`Unsafe image path: ${reference}`);
    }

    const contents = await readFile(fullPath);
    const sha256 = createHash("sha256")
      .update(contents)
      .digest("hex");

    const previous = manifest.images[reference];

    if (previous && previous.sha256 !== sha256) {
      throw new Error(
        `Image changed since previous upload: ${filename}`
      );
    }

    plan.push({
      reference,
      filename,
      fullPath,
      sha256,
      bytes: contents.length,
      alreadyUploaded: Boolean(previous),
    });
  }

  console.log("\nCLOUDINARY MIGRATION PLAN");
  console.log("-------------------------");

  for (const item of plan) {
    console.log(
      `${item.alreadyUploaded ? "UPLOADED" : "PENDING"}: ` +
      `${item.filename} (${item.bytes} bytes)`
    );
  }

  console.log(`\nUnique local images: ${plan.length}`);
  console.log(
    `Pending uploads: ${
      plan.filter((item) => !item.alreadyUploaded).length
    }`
  );

  if (!UPLOAD_MODE) {
    console.log("\nDRY RUN ONLY");
    console.log("No images uploaded.");
    console.log("No database records changed.");
    return;
  }

  // Require an existing database backup before uploading.
  const backupFiles = await readdir(backupDir);

  if (!backupFiles.some(
    (name) =>
      name.startsWith("product-images-") &&
      name.endsWith(".json")
  )) {
    throw new Error("Product image backup not found.");
  }

  for (const item of plan) {
    if (manifest.images[item.reference]) {
      console.log(`SKIPPED: ${item.filename}`);
      continue;
    }

    // Reuse any existing upload with identical content.
    const duplicate = Object.values(manifest.images).find(
      (entry) => entry.sha256 === item.sha256
    );

    if (duplicate) {
      manifest.images[item.reference] = { ...duplicate };
      await saveManifest(manifest);
      console.log(`REUSED: ${item.filename}`);
      continue;
    }

    console.log(`Uploading: ${item.filename}`);

    const result = await cloudinary.uploader.upload(
      item.fullPath,
      {
        folder: "noa-fine-jewelry/products",
        resource_type: "image",
        overwrite: false,
      }
    );

    const url = new URL(result.secure_url);
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com" ||
      !url.pathname.startsWith(
        `/${cloudName}/image/upload/`
      ) ||
      !result.public_id
    ) {
      throw new Error(
        `Unexpected Cloudinary response for ${item.filename}`
      );
    }

    manifest.images[item.reference] = {
      sha256: item.sha256,
      imageUrl: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
    };

    // Save progress after each successful upload.
    await saveManifest(manifest);

    console.log(`SUCCESS: ${item.filename}`);
  }

  console.log("\nUploads recorded in:");
  console.log(manifestPath);
  console.log("Database image references remain unchanged.");
}

try {
  await migrate();
} catch (error) {
  console.error("Migration preparation failed:", error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
