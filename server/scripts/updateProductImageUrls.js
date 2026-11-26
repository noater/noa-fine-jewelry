
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "../db.js";

const APPLY = process.argv.includes("--apply");

const backupDir = path.join(
  os.homedir(),
  "NOA-Fine-Jewelry-Backups"
);

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

function validateCloudinaryImage(entry) {
  if (
    !entry ||
    typeof entry.imageUrl !== "string" ||
    typeof entry.publicId !== "string" ||
    !entry.publicId
  ) {
    throw new Error("Incomplete Cloudinary image entry");
  }

  const url = new URL(entry.imageUrl);
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

  if (
    !cloudName ||
    url.protocol !== "https:" ||
    url.hostname !== "res.cloudinary.com" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.pathname.startsWith(
      `/${cloudName}/image/upload/`
    )
  ) {
    throw new Error("Invalid Cloudinary image URL");
  }

  return entry.imageUrl;
}

async function updateImages() {
  const manifest = await readJson(
    path.join(backupDir, "cloudinary-image-manifest.json")
  );

  const files = (await readdir(backupDir))
    .filter(
      (name) =>
        name.startsWith("product-images-") &&
        name.endsWith(".json")
    )
    .sort();

  if (!files.length) {
    throw new Error("Original image backup not found");
  }

  const backup = await readJson(
    path.join(backupDir, files.at(-1))
  );

  const products = await prisma.product.findMany({
    select: {
      id: true,
      image: true,
    },
  });

  const galleryImages = await prisma.productImage.findMany({
    select: {
      id: true,
      imagePath: true,
    },
  });

  // Confirm the database still matches our backup.
  if (
    products.length !== backup.products.length ||
    galleryImages.length !== backup.galleryImages.length
  ) {
    throw new Error(
      "Database records differ from the backup"
    );
  }

  for (const product of products) {
    const original = backup.products.find(
      (item) => item.id === product.id
    );

    if (!original || original.image !== product.image) {
      throw new Error(
        `Product ${product.id} has changed since backup`
      );
    }
  }

  for (const image of galleryImages) {
    const original = backup.galleryImages.find(
      (item) => item.id === image.id
    );

    if (
      !original ||
      original.imagePath !== image.imagePath
    ) {
      throw new Error(
        `Gallery image ${image.id} has changed since backup`
      );
    }
  }

  const replacementUrl = (reference) => {
    if (
      typeof reference !== "string" ||
      !reference.startsWith("/images/")
    ) {
      throw new Error(
        `Unexpected image reference: ${reference}`
      );
    }

    const entry = manifest.images?.[reference];

    if (!entry) {
      throw new Error(
        `No Cloudinary upload for ${reference}`
      );
    }

    return validateCloudinaryImage(entry);
  };

  const productUpdates = products.map((product) => ({
    id: product.id,
    oldImage: product.image,
    newImage: replacementUrl(product.image),
  }));

  const galleryUpdates = galleryImages.map((image) => ({
    id: image.id,
    oldImage: image.imagePath,
    newImage: replacementUrl(image.imagePath),
  }));

  const uniqueUrls = new Set([
    ...productUpdates.map((item) => item.newImage),
    ...galleryUpdates.map((item) => item.newImage),
  ]);

  console.log("\nDATABASE IMAGE UPDATE");
  console.log("---------------------");
  console.log(`Products to update: ${productUpdates.length}`);
  console.log(`Gallery records to update: ${galleryUpdates.length}`);
  console.log(`Unique Cloudinary images: ${uniqueUrls.size}`);
  console.log("Backup consistency: PASSED");
  console.log("Cloudinary URL validation: PASSED");

  if (!APPLY) {
    console.log("\nDRY RUN ONLY");
    console.log("No database records changed.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      for (const product of productUpdates) {
        const result = await tx.product.updateMany({
          where: {
            id: product.id,
            image: product.oldImage,
          },
          data: {
            image: product.newImage,
          },
        });

        if (result.count !== 1) {
          throw new Error(
            `Product ${product.id} changed during migration`
          );
        }
      }

      for (const image of galleryUpdates) {
        const result = await tx.productImage.updateMany({
          where: {
            id: image.id,
            imagePath: image.oldImage,
          },
          data: {
            imagePath: image.newImage,
          },
        });

        if (result.count !== 1) {
          throw new Error(
            `Gallery image ${image.id} changed during migration`
          );
        }
      }
    },
    {
      maxWait: 10000,
      timeout: 30000,
    }
  );

  console.log("\nDatabase image references updated successfully.");
}

try {
  await updateImages();
} catch (error) {
  console.error("Image update failed:", error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
