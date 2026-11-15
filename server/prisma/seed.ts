
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { getProducts } from "../../src/data/products.js";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  const products = getProducts();

  // Seed the original jewelry products.
  for (const product of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: {},
      create: {
        id: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
        image: product.image,
        description: product.description,
        requiresSize: product.requiresSize,
      },
    });
  }

  // Keep automatic IDs above the imported product IDs.
  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Product"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Product"), 1),
      true
    )
  `;

  console.log(`Seeded ${products.length} products.`);

  // Seed the first product's gallery photographs.
  const firstRing = products.find((product) => product.id === 1);

  if (!firstRing) {
    throw new Error("Geometric Signet Ring (ID 1) not found");
  }

  const galleryImages = [
    {
      productId: firstRing.id,
      imagePath: firstRing.image,
      altText: "14K yellow gold geometric signet ring, angled view",
      sortOrder: 0,
    },
    {
      productId: firstRing.id,
      imagePath: "/images/geometric-signet-ring-side.jpeg",
      altText: "Side view of a 14K yellow gold geometric signet ring",
      sortOrder: 1,
    },
  ];

  let createdImages = 0;

  for (const image of galleryImages) {
    const existingImage = await prisma.productImage.findFirst({
      where: {
        productId: image.productId,
        imagePath: image.imagePath,
      },
    });

    if (!existingImage) {
      await prisma.productImage.create({
        data: image,
      });

      createdImages++;
    }
  }

  console.log(
    `Gallery images: ${createdImages} created, ${
      galleryImages.length - createdImages
    } already existed.`
  );
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
