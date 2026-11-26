
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "../db.js";

async function backupProductImages() {
  const products = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      image: true,
      deletedAt: true,
    },
    orderBy: { id: "asc" },
  });

  const galleryImages = await prisma.productImage.findMany({
    select: {
      id: true,
      productId: true,
      imagePath: true,
      altText: true,
      sortOrder: true,
    },
    orderBy: { id: "asc" },
  });

  const backup = {
    createdAt: new Date().toISOString(),
    purpose: "Original product image references before Cloudinary migration",
    products,
    galleryImages,
  };

  const backupDirectory = path.join(
    os.homedir(),
    "NOA-Fine-Jewelry-Backups"
  );

  await mkdir(backupDirectory, { recursive: true });

  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, "-");

  const backupPath = path.join(
    backupDirectory,
    `product-images-${timestamp}.json`
  );

  await writeFile(
    backupPath,
    JSON.stringify(backup, null, 2),
    { flag: "wx", mode: 0o600 }
  );

  console.log("Backup saved successfully.");
  console.log(`Location: ${backupPath}`);
  console.log(`Products: ${products.length}`);
  console.log(`Gallery records: ${galleryImages.length}`);
}

try {
  await backupProductImages();
} catch (error) {
  console.error("Backup failed:", error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
