
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../db.js";

const scriptDirectory = path.dirname(
  fileURLToPath(import.meta.url)
);

const imageDirectory = path.resolve(
  scriptDirectory,
  "../../public/images"
);

async function auditImages() {
  const [products, galleryImages] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        image: true,
        deletedAt: true,
      },
    }),
    prisma.productImage.findMany({
      select: {
        id: true,
        productId: true,
        imagePath: true,
      },
    }),
  ]);

  const references = [
    ...products.map((product) => product.image),
    ...galleryImages.map((image) => image.imagePath),
  ];

  const localReferences = [
    ...new Set(
      references.filter(
        (reference) =>
          typeof reference === "string" &&
          reference.startsWith("/images/")
      )
    ),
  ];

  const externalReferences = references.filter(
    (reference) =>
      typeof reference === "string" &&
      !reference.startsWith("/images/")
  );

  let missing = 0;

  console.log("\nPRODUCT IMAGE AUDIT");
  console.log("-------------------");

  for (const reference of localReferences) {
    const filename = reference.slice("/images/".length);
    const filePath = path.resolve(imageDirectory, filename);

    // Never allow references to escape the images folder.
    if (path.dirname(filePath) !== imageDirectory) {
      console.log(`INVALID PATH: ${reference}`);
      missing++;
      continue;
    }

    try {
      const info = await stat(filePath);

      if (!info.isFile()) {
        throw new Error("Not a file");
      }

      console.log(`FOUND: ${filename} (${info.size} bytes)`);
    } catch {
      console.log(`MISSING: ${filename}`);
      missing++;
    }
  }

  console.log("\nSUMMARY");
  console.log(`Total products: ${products.length}`);
  console.log(
    `Active products: ${
      products.filter((product) => !product.deletedAt).length
    }`
  );
  console.log(`Gallery records: ${galleryImages.length}`);
  console.log(`Unique local images: ${localReferences.length}`);
  console.log(`External image references: ${externalReferences.length}`);
  console.log(`Missing or invalid files: ${missing}`);

  if (missing > 0) {
    process.exitCode = 1;
  }
}

try {
  await auditImages();
} catch (error) {
  console.error("Image audit failed:", error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
