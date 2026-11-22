-- CreateTable
CREATE TABLE "AcademicYear" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicYear_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolPopulation" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "maleStudents" INTEGER NOT NULL DEFAULT 0,
    "femaleStudents" INTEGER NOT NULL DEFAULT 0,
    "totalStudents" INTEGER NOT NULL DEFAULT 0,
    "maleTeachers" INTEGER NOT NULL DEFAULT 0,
    "femaleTeachers" INTEGER NOT NULL DEFAULT 0,
    "qualifiedTeachers" INTEGER NOT NULL DEFAULT 0,
    "unqualifiedTeachers" INTEGER NOT NULL DEFAULT 0,
    "totalTeachers" INTEGER NOT NULL DEFAULT 0,
    "totalClassrooms" INTEGER NOT NULL DEFAULT 0,
    "functionalClassrooms" INTEGER NOT NULL DEFAULT 0,
    "damagedClassrooms" INTEGER NOT NULL DEFAULT 0,
    "waterAvailable" BOOLEAN NOT NULL DEFAULT false,
    "electricityAvailable" BOOLEAN NOT NULL DEFAULT false,
    "toiletsAvailable" BOOLEAN NOT NULL DEFAULT false,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolPopulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolClassEnrollment" (
    "id" TEXT NOT NULL,
    "schoolPopulationId" TEXT NOT NULL,
    "className" TEXT NOT NULL,
    "maleStudents" INTEGER NOT NULL DEFAULT 0,
    "femaleStudents" INTEGER NOT NULL DEFAULT 0,
    "totalStudents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolClassEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_name_key" ON "AcademicYear"("name");

-- CreateIndex
CREATE INDEX "SchoolPopulation_academicYearId_idx" ON "SchoolPopulation"("academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolPopulation_schoolId_academicYearId_key" ON "SchoolPopulation"("schoolId", "academicYearId");

-- CreateIndex
CREATE INDEX "SchoolClassEnrollment_schoolPopulationId_idx" ON "SchoolClassEnrollment"("schoolPopulationId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClassEnrollment_schoolPopulationId_className_key" ON "SchoolClassEnrollment"("schoolPopulationId", "className");

-- AddForeignKey
ALTER TABLE "SchoolPopulation" ADD CONSTRAINT "SchoolPopulation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolPopulation" ADD CONSTRAINT "SchoolPopulation_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClassEnrollment" ADD CONSTRAINT "SchoolClassEnrollment_schoolPopulationId_fkey" FOREIGN KEY ("schoolPopulationId") REFERENCES "SchoolPopulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
