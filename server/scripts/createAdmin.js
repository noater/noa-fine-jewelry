
import bcrypt from "bcryptjs";
import { prisma } from "../db.js";

async function createAdmin() {
  const email = process.env.ADMIN_SETUP_EMAIL
    ?.trim()
    .toLowerCase();

  const password = process.env.ADMIN_SETUP_PASSWORD;

  // Validate the supplied credentials.
  if (
    !email ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("A valid admin email is required.");
  }

  if (
    !password ||
    password.length < 12 ||
    password.length > 200
  ) {
    throw new Error(
      "Admin password must contain 12–200 characters."
    );
  }

  // Never overwrite or promote an existing user.
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    throw new Error(
      "This email already belongs to an account. No changes made."
    );
  }

  // Store only a secure hash, never the original password.
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: "ADMIN",
    },
  });

  console.log("Administrator account created successfully.");
}

try {
  await createAdmin();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
