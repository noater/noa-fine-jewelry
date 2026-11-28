-- CreateTable
CREATE TABLE "CartMerge" (
    "userId" INTEGER NOT NULL,
    "mergeId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CartMerge_pkey" PRIMARY KEY ("userId","mergeId")
);

-- AddForeignKey
ALTER TABLE "CartMerge" ADD CONSTRAINT "CartMerge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
