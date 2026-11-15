
import { createApp } from "./app.js";
import { prisma } from "./db.js";

const PORT = 3000;

const app = createApp(prisma);

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
