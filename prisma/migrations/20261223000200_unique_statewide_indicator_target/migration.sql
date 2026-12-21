-- PostgreSQL UNIQUE constraints treat NULL values as distinct. This partial index
-- guarantees one state-wide target per indicator and fiscal year.
CREATE UNIQUE INDEX "IndicatorTarget_statewide_indicatorId_fiscalYear_key"
ON "IndicatorTarget" ("indicatorId", "fiscalYear")
WHERE "lgaId" IS NULL;
