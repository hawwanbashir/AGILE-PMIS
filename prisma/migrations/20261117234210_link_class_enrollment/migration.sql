-- AlterTable
ALTER TABLE "SchoolClassEnrollment" ADD COLUMN     "schoolClassId" TEXT;

-- AddForeignKey
ALTER TABLE "SchoolClassEnrollment" ADD CONSTRAINT "SchoolClassEnrollment_schoolClassId_fkey" FOREIGN KEY ("schoolClassId") REFERENCES "SchoolClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;
